/**
 * npm run verify [-- fp32|q8|int8|uint8|fp16]
 *
 * Runs the prompts from prompts.json through the app's own pipeline in Node
 * (transformers.js forward pass from src/model/gpt2Runtime.ts + softmax/topK from
 * src/model/math.ts) and compares against the PyTorch reference in
 * fixtures/gpt2_top20.json (run reference.py first).
 *
 * Pass criteria:
 *   fp32 — same input ids, same top-20 id set, max |Δp| ≤ 1e-4 on every prompt
 *   other variants — report only (quantisation drift is expected); flags top-1 changes
 *
 * Writes the report to docs/artefacts/verify-<date>.txt.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { encode, lastLogits, loadGpt2 } from '../../src/model/gpt2Runtime.ts'
import { isVariant, VARIANTS, type Variant } from '../../src/model/variants.ts'
import { softmax, topK } from '../../src/model/math.ts'
import { prepareInputIds } from '../../src/model/predict.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..', '..')
const FP32_TOL = 1e-4

interface RefEntry {
  prompt: string
  input_ids: number[]
  top: { id: number; token: string; prob: number }[]
}
interface Reference {
  model: string
  generated: string
  versions: Record<string, string>
  results: RefEntry[]
}

let ref: Reference
try {
  ref = JSON.parse(readFileSync(join(HERE, 'fixtures', 'gpt2_top20.json'), 'utf8')) as Reference
} catch {
  console.error('Missing fixtures/gpt2_top20.json — run scripts/verify/reference.py first.')
  process.exit(1)
}

const arg = process.argv[2]
const DEFAULT_VARIANTS: Variant[] = ['fp32', 'fp16', 'q8']
const dtypes: Variant[] = isVariant(arg) ? [arg] : DEFAULT_VARIANTS

const lines: string[] = []
const log = (s = '') => {
  lines.push(s)
  console.log(s)
}
const short = (s: string, n = 34) => {
  const j = JSON.stringify(s)
  return j.length > n ? j.slice(0, n - 1) + '…' : j
}

log(`Next-Token Visualizer — verification report`)
log(`Run: ${new Date().toISOString()}  (node ${process.version})`)
log(`Reference: ${ref.model}, generated ${ref.generated}, ${JSON.stringify(ref.versions)}`)
log(`Compared: transformers.js (Xenova/gpt2) through src/model/{gpt2Runtime,math,predict}.ts`)
log(`Metrics per prompt: ids = input token ids identical; set = |top-20 ∩ ref top-20|;`)
log(`  rank = positions with the same id as ref; top1 = same #1 token; max|Δp| over ref's top-20 ids`)

let failed = false

for (const dtype of dtypes) {
  log()
  log(`=== variant: ${dtype} (${VARIANTS[dtype].dtype}, onnx/${VARIANTS[dtype].file}*.onnx, ~${VARIANTS[dtype].mb} MB) ${dtype === 'fp32' ? `(pass: set 20/20, max|Δp| ≤ ${FP32_TOL})` : '(report only)'}`)
  const t0 = performance.now()
  const gpt2 = await loadGpt2({ variant: dtype, device: 'cpu' })
  log(`loaded in ${Math.round(performance.now() - t0)} ms`)
  log(
    `${'prompt'.padEnd(36)} ids   set    rank   top1   max|Δp|     ours #1 (p)            ref #1 (p)`,
  )

  let worst = 0
  let setTotal = 0
  let rankTotal = 0
  let top1Total = 0

  for (const r of ref.results) {
    const ids = prepareInputIds(encode(gpt2.tokenizer, r.prompt))
    const idsOk = ids.length === r.input_ids.length && ids.every((v, i) => v === r.input_ids[i])
    const probs = softmax(await lastLogits(gpt2, r.prompt), 1)
    const ours = topK(probs, 20)
    const refIds = r.top.map((t) => t.id)
    const set = ours.filter((id) => refIds.includes(id)).length
    const rank = ours.filter((id, i) => id === refIds[i]).length
    const top1 = ours[0] === refIds[0]
    const maxDiff = Math.max(...r.top.map((t) => Math.abs(probs[t.id] - t.prob)))
    worst = Math.max(worst, maxDiff)
    setTotal += set
    rankTotal += rank
    top1Total += top1 ? 1 : 0

    const pass = idsOk && set === 20 && maxDiff <= FP32_TOL
    if (dtype === 'fp32' && !pass) failed = true
    const flag = dtype === 'fp32' ? (pass ? '' : '  ✗ FAIL') : top1 ? '' : '  ! top-1 differs'

    log(
      `${short(r.prompt).padEnd(36)} ${idsOk ? 'ok ' : 'NO '}  ${String(set).padStart(2)}/20  ${String(rank).padStart(2)}/20  ${top1 ? 'yes' : 'no '}    ${maxDiff.toExponential(2).padEnd(10)}  ${short(gpt2.vocab.decoded[ours[0]], 12).padEnd(12)} ${probs[ours[0]].toFixed(4)}    ${short(r.top[0].token, 12).padEnd(12)} ${r.top[0].prob.toFixed(4)}${flag}`,
    )
  }

  const n = ref.results.length
  log(
    `summary ${dtype}: ${n} prompts · set overlap ${((setTotal / (20 * n)) * 100).toFixed(1)}% · exact rank ${((rankTotal / (20 * n)) * 100).toFixed(1)}% · top-1 ${top1Total}/${n} · worst max|Δp| ${worst.toExponential(2)}`,
  )
  await gpt2.model.dispose()
}

log()
log(dtypes.includes('fp32') ? (failed ? 'RESULT: FAIL (fp32)' : 'RESULT: PASS (fp32)') : `RESULT: ${dtypes.join(', ')} report only`)

const date = new Date().toLocaleDateString('en-CA') // local YYYY-MM-DD
const outDir = join(ROOT, 'docs', 'artefacts')
mkdirSync(outDir, { recursive: true })
const outFile = join(outDir, `verify-${date}${arg ? `-${arg}` : ''}.txt`)
writeFileSync(outFile, lines.join('\n') + '\n')
console.log(`\nsaved ${outFile.slice(ROOT.length + 1)}`)
process.exit(failed ? 1 : 0)
