/**
 * npm run verify:local [-- http://localhost:8080 [http://localhost:8081 …]] [--capture]
 *
 * Sanity checks for a running llama-server, through the app's own parsers
 * (src/model/llamaApi.ts). There's no exact reference here (the model is a
 * 4-bit GGUF, not GPT-2), so this checks behaviour rather than numbers:
 *
 *   - /health and /v1/models answer; model name and vocab size are readable
 *   - every prompt returns a top-N list that is sorted with Σp ≤ 1
 *   - the returned list does not depend on the request temperature (raw probs)
 *   - /tokenize pieces join back into the exact prompt text
 *   - latency for N = 20 vs N = 100, cold (first call) and warm (prompt cached)
 *
 * --capture also writes raw /completion and /tokenize JSON to
 * src/model/fixtures/ for the unit tests.
 *
 * Writes the report to docs/artefacts/verify-local-<model>-<date>.txt.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  getHealth,
  getInfo,
  getProps,
  getTopN,
  parseCompletionTopN,
  tokenize,
} from '../../src/model/llamaApi.ts'
import { normalizeEndpointUrl } from '../../src/model/endpoints.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..', '..')
const prompts = JSON.parse(readFileSync(join(HERE, 'prompts.json'), 'utf8')) as string[]

const args = process.argv.slice(2)
const capture = args.includes('--capture')
const urls = args.filter((a) => !a.startsWith('--')).map(normalizeEndpointUrl)
if (urls.some((u) => u === null)) {
  console.error('Usage: npm run verify:local -- [http://localhost:8080 …] [--capture]')
  process.exit(2)
}
const endpoints = (urls.length > 0 ? urls : ['http://localhost:8080']) as string[]

const short = (s: string, n = 34) => {
  const j = JSON.stringify(s)
  return j.length > n ? j.slice(0, n - 1) + '…' : j
}
const pct = (p: number) => `${(p * 100).toFixed(1)}%`
const ms = (t: number) => `${t.toFixed(0)} ms`
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0

async function timed<T>(fn: () => Promise<T>): Promise<[T, number]> {
  const t0 = performance.now()
  const v = await fn()
  return [v, performance.now() - t0]
}

async function rawCompletion(base: string, prompt: string, temperature: number): Promise<unknown> {
  const res = await fetch(`${base}/completion`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // No prompt cache: reusing a cached prefix shifts the numbers by ~1e-4 on its own
    // (seen on Gemma 3 4B), which would hide what temperature does.
    body: JSON.stringify({ prompt, n_predict: 1, n_probs: 20, temperature, cache_prompt: false }),
  })
  return res.json()
}

let failures = 0

for (const base of endpoints) {
  const lines: string[] = []
  const log = (s = '') => {
    lines.push(s)
    console.log(s)
  }
  const fail = (s: string) => {
    failures++
    log(`  FAIL ${s}`)
  }

  const health = await getHealth(base).catch((e: unknown) => `unreachable (${String(e)})`)
  if (health !== 'ok') {
    console.error(`${base}: ${health}. Start llama-server first (see README).`)
    failures++
    continue
  }
  const info = await getInfo(base)
  // Empty text starts from the model's own start-of-text token, as the app does.
  const bos = (await getProps(base)).bosToken
  log(`llama-server verification — ${new Date().toISOString()}`)
  log(`endpoint: ${base}`)
  log(`model:    ${info.name}${info.quant ? ` (${info.quant})` : ''}  [${info.modelId}]`)
  log(`vocab:    ${info.vocabSize ?? 'unknown'}`)
  log(`start token for empty text: ${bos ?? '(none)'}`)
  log()

  log('prompt                              N=100 cold  N=100 warm  N=20 warm  top-1            p      Σtop100  tokens  round-trip')
  const cold: number[] = []
  const warm100: number[] = []
  const warm20: number[] = []
  for (const prompt of prompts) {
    let row = short(prompt).padEnd(36)
    const input = prompt === '' && bos ? bos : prompt
    try {
      const [top100, tCold] = await timed(() => getTopN(base, input, 100))
      const [, tWarm100] = await timed(() => getTopN(base, input, 100))
      const [top20, tWarm20] = await timed(() => getTopN(base, input, 20))
      cold.push(tCold)
      warm100.push(tWarm100)
      warm20.push(tWarm20)

      const sum = top100.reduce((a, t) => a + t.prob, 0)
      const sorted = top100.every((t, i) => i === 0 || top100[i - 1].prob >= t.prob - 1e-12)
      if (!sorted) fail(`${short(prompt)}: top-N not sorted`)
      if (sum > 1 + 1e-6) fail(`${short(prompt)}: Σp = ${sum} > 1`)
      if (top20[0]?.id !== top100[0]?.id) fail(`${short(prompt)}: N=20 and N=100 disagree on top-1`)

      const pieces = await tokenize(base, prompt)
      const joined = pieces.map((p) => p.piece).join('')
      const roundTrip = joined === prompt
      if (!roundTrip) fail(`${short(prompt)}: tokenize pieces join to ${short(joined)}`)

      row +=
        ms(tCold).padStart(10) +
        ms(tWarm100).padStart(12) +
        ms(tWarm20).padStart(11) +
        '  ' +
        short(top100[0].token, 16).padEnd(17) +
        pct(top100[0].prob).padStart(6) +
        pct(sum).padStart(9) +
        String(pieces.length).padStart(8) +
        (roundTrip ? '  ok' : '  MISMATCH')
    } catch (e) {
      row += `  ERROR ${e instanceof Error ? e.message : String(e)}`
      failures++
    }
    log(row)
  }
  log()
  log(`median latency: N=100 cold ${ms(median(cold))}, N=100 warm ${ms(median(warm100))}, N=20 warm ${ms(median(warm20))}`)

  // Are the returned probabilities raw, i.e. independent of the request temperature?
  const probe = 'The capital of France is'
  // One after the other, so both are evaluated the same way.
  const a = await rawCompletion(base, probe, 1)
  const ta = parseCompletionTopN(a)
  const tb = new Map(parseCompletionTopN(await rawCompletion(base, probe, 0.3)).map((t) => [t.id, t.prob]))
  const maxDiff = Math.max(...ta.map((t) => Math.abs(t.prob - (tb.get(t.id) ?? 0))))
  log(`temperature independence (T=1 vs T=0.3, top-20 on ${short(probe)}): max |Δp| = ${maxDiff.toExponential(2)}`)
  if (maxDiff > 1e-6) fail('returned probabilities change with the request temperature (not raw)')

  // How does a trailing space tokenize?
  const trailing = await tokenize(base, 'I love my ')
  log(`"I love my " tokenizes as: ${trailing.map((p) => p.display).join(' | ')}`)

  if (capture) {
    const dir = join(ROOT, 'src', 'model', 'fixtures')
    mkdirSync(dir, { recursive: true })
    const tok = await fetch(`${base}/tokenize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'unbelievable café 🙂', with_pieces: true }),
    }).then((r) => r.json())
    writeFileSync(join(dir, 'llama-completion.json'), JSON.stringify(a, null, 2) + '\n')
    writeFileSync(join(dir, 'llama-tokenize.json'), JSON.stringify(tok, null, 2) + '\n')
    log(`captured fixtures → src/model/fixtures/`)
  }

  const slug = info.name.replace(/[^\w.-]+/g, '_')
  const out = join(ROOT, 'docs', 'artefacts', `verify-local-${slug}-${new Date().toISOString().slice(0, 10)}.txt`)
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, lines.join('\n') + '\n')
  console.log(`\nSaved ${out}\n`)
}

process.exit(failures > 0 ? 1 : 0)
