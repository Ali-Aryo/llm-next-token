/**
 * npm run verify:temperature
 *
 * How good is the temperature *estimate* used for local (llama-server) columns?
 * Those servers return only their top 100 tokens, but softmax(logits / T) needs
 * the whole vocabulary. GPT-2 gives us every logit, so we can measure each
 * estimator against the exact answer: for every prompt in prompts.json and each
 * temperature, the largest error over the 20 probabilities the app would show.
 *
 *   app       — src/model/topN.ts temperTopN: the unseen rest is modelled as
 *               tokens no likelier than the 100th, reweighted by p^(1/T)
 *   renorm    — rejected: p^(1/T) renormalised over the 100 (rest ignored)
 *   holdRest  — rejected (first version): the rest's probability held fixed
 *
 * The ranking is identical for all three (p^(1/T) keeps the order).
 * Writes docs/artefacts/temperature-estimate-<date>.txt.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { lastLogits, loadGpt2 } from '../../src/model/gpt2Runtime.ts'
import { softmax, topK } from '../../src/model/math.ts'
import { temperTopN } from '../../src/model/topN.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..', '..')
const prompts = JSON.parse(readFileSync(join(HERE, 'prompts.json'), 'utf8')) as string[]
const N = 100 // what the app requests from llama-server (LOCAL_N_PROBS)
const SHOWN = 20
const TEMPS = [0.3, 0.5, 0.7, 1, 1.5, 2, 2.5]

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0)
function tempered(p: readonly number[], t: number): number[] {
  const logs = p.map((x) => Math.log(x) / t)
  const max = Math.max(...logs)
  return logs.map((l) => Math.exp(l - max))
}
const ESTIMATORS: Record<string, (p: readonly number[], t: number) => number[]> = {
  app: temperTopN,
  renorm: (p, t) => {
    const w = tempered(p, t)
    const z = sum(w)
    return w.map((x) => x / z)
  },
  holdRest: (p, t) => {
    if (t === 1) return [...p]
    const covered = sum(p)
    const w = tempered(p, t)
    const z = sum(w)
    return w.map((x) => (covered * x) / z)
  },
}

const lines: string[] = []
const log = (s = '') => {
  lines.push(s)
  console.log(s)
}
const pts = (x: number) => (x * 100).toFixed(2)
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]

log('Temperature estimate vs. exact: GPT-2 fp32, estimated from its top 100 (as for local columns)')
log(`Run: ${new Date().toISOString()}  (node ${process.version})`)
log(`Cell = median / worst over ${prompts.length} prompts of max |estimated − exact| across the ${SHOWN} shown tokens, in percentage points.`)
log()

const gpt2 = await loadGpt2({ variant: 'fp32', device: 'cpu' })
const names = Object.keys(ESTIMATORS)
const errors = new Map<string, number[]>() // `${name}@${t}` → per-prompt max error
const restMass = new Map<number, number[]>()

for (const prompt of prompts) {
  const logits = await lastLogits(gpt2, prompt)
  const raw = softmax(logits, 1)
  const ids = topK(raw, N)
  const p = ids.map((id) => raw[id])
  for (const t of TEMPS) {
    const exact = softmax(logits, t)
    restMass.set(t, [...(restMass.get(t) ?? []), 1 - sum(ids.map((id) => exact[id]))])
    for (const name of names) {
      const q = ESTIMATORS[name](p, t)
      let worst = 0
      for (let j = 0; j < SHOWN; j++) worst = Math.max(worst, Math.abs(q[j] - exact[ids[j]]))
      const key = `${name}@${t}`
      errors.set(key, [...(errors.get(key) ?? []), worst])
    }
  }
}

const short = (x: string, n = 26) => {
  const j = JSON.stringify(x)
  return j.length > n ? j.slice(0, n - 1) + '…' : j
}
log(`T     ${names.map((n) => n.padStart(16)).join('')}   outside top ${N}   app's worst prompt`)
for (const t of TEMPS) {
  const cells = names.map((n) => {
    const e = errors.get(`${n}@${t}`) ?? [0]
    return `${pts(median(e))} / ${pts(Math.max(...e))}`.padStart(16)
  })
  const appErr = errors.get(`app@${t}`) ?? [0]
  const worstPrompt = Math.max(...appErr) > 0 ? short(prompts[appErr.indexOf(Math.max(...appErr))]) : '—'
  log(
    `${t.toFixed(2).padEnd(6)}${cells.join('')}   ${`${(median(restMass.get(t) ?? [0]) * 100).toFixed(1)}%`.padStart(15)}   ${worstPrompt}`,
  )
}

log()
log('Reading: "app" is exact at T = 1 and stays within ~2 points (median) at every temperature.')
log('"holdRest" (the first version) breaks at low T: the rest really shrinks towards 0 there.')
log('"renorm" is good at low T but wrong at T = 1 itself, where the rest is 39% (median).')
log('Column "outside top 100" = exact probability of everything the server does not report (median).')

await gpt2.model.dispose()
const date = new Date().toLocaleDateString('en-CA')
const out = join(ROOT, 'docs', 'artefacts', `temperature-estimate-${date}.txt`)
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, lines.join('\n') + '\n')
console.log(`\nsaved ${out.slice(ROOT.length + 1)}`)
