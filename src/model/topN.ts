/**
 * The next-token pipeline for providers that return only their N most likely
 * tokens (llama-server), not the full vocabulary. It mirrors `predict()` in
 * predict.ts, with two honest differences that the UI labels:
 *
 *  1. The partial-word filter can only search the N tokens returned. A word
 *     the model finds unlikely may have no match even though a token exists.
 *  2. Temperature is estimated. The probability outside the top N is modelled
 *     as tokens no likelier than the Nth, and everything is reweighted by
 *     p^(1/T). Exact at T = 1; measured against GPT-2's full logits in
 *     scripts/verify/approx-temp.mts (median error ≤ 1.8 points at any T).
 */
import { labelFromBytes, visibleWhitespace } from './bytes.ts'
import { clampT, topPIndex } from './math.ts'
import { splitContext } from './predict.ts'
import type {
  DisplayCandidate,
  PredictOptions,
  PredictResult,
  PredictView,
  TopToken,
} from './types.ts'

export type GetTopN = (context: string) => Promise<TopToken[]>

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0)

/**
 * Estimated probabilities at temperature T from raw (T = 1) top-N probabilities.
 *
 * Exactly, softmax(logit / T)_i = p_i^(1/T) / Σ_all p_j^(1/T), but the sum runs
 * over the whole vocabulary and we only know N terms. The unknown rest has
 * total probability 1 − Σp and every token in it is at most as likely as the
 * Nth, so model it as (1 − Σp) / p_N tokens of probability p_N each.
 *
 * Exact at T = 1. Two simpler rules were measured and rejected: renormalising
 * over the N (wrong at T = 1 itself) and holding the rest fixed (up to 46
 * points off at low T). See docs/build-log.md, 2026-12-08 M6.
 */
export function temperTopN(probs: readonly number[], temperature: number): number[] {
  const t = clampT(temperature)
  if (t === 1 || probs.length === 0) return [...probs]
  const covered = sum(probs)
  const rest = Math.max(0, 1 - covered)
  const pN = Math.min(...probs)
  // Log space: p^(1/T) underflows at low T.
  const logs = probs.map((p) => Math.log(p) / t)
  const max = Math.max(...logs)
  if (!Number.isFinite(max)) return [...probs] // all zero
  const w = logs.map((l) => Math.exp(l - max))
  const restW = rest > 0 && pN > 0 ? (rest / pN) * Math.exp(Math.log(pN) / t - max) : 0
  const z = sum(w) + restW
  return w.map((x) => x / z)
}

interface Labelled {
  text: string
  display: string
  isByte: boolean
}

function label(t: TopToken): Labelled {
  if (t.bytes && t.bytes.length > 0) return labelFromBytes(t.bytes)
  const isByte = t.token.includes('�')
  return {
    text: t.token,
    display: isByte ? '⟨?⟩' : t.token === '' ? '∅' : visibleWhitespace(t.token),
    isByte,
  }
}

/** Indices sorted by probability, highest first (stable: server order breaks ties). */
function rank(probs: readonly number[], keep: (i: number) => boolean): number[] {
  const idx: number[] = []
  for (let i = 0; i < probs.length; i++) if (keep(i)) idx.push(i)
  return idx.sort((a, b) => probs[b] - probs[a] || a - b)
}

export async function predictFromTopN(
  text: string,
  opts: PredictOptions,
  getTopN: GetTopN,
): Promise<PredictResult> {
  const { context, partial } = splitContext(text)
  if (partial === '') return nextView(text, '', opts, getTopN)

  const top = await getTopN(context)
  const labels = top.map(label)
  const probs = temperTopN(
    top.map((t) => t.prob),
    opts.temperature,
  )
  const ids = rank(probs, (i) => !labels[i].isByte && labels[i].text.startsWith(partial))
  if (ids.length === 0) return nextView(text, partial, opts, getTopN)
  // The most likely match is exactly what was typed: the word looks finished.
  if (labels[ids[0]].text === partial) return nextView(text, '', opts, getTopN)

  const kept = sum(ids.map((i) => probs[i]))
  return build('completing', '', context, partial, top, labels, probs, ids, kept, opts)
}

async function nextView(
  text: string,
  unmatched: string,
  opts: PredictOptions,
  getTopN: GetTopN,
): Promise<PredictResult> {
  const top = await getTopN(text)
  const labels = top.map(label)
  const probs = temperTopN(
    top.map((t) => t.prob),
    opts.temperature,
  )
  const ids = rank(probs, () => true)
  return build('next', unmatched, text, '', top, labels, probs, ids, 1, opts)
}

function build(
  view: PredictView,
  unmatched: string,
  context: string,
  partial: string,
  top: TopToken[],
  labels: Labelled[],
  probs: number[],
  ids: number[],
  kept: number,
  opts: PredictOptions,
): PredictResult {
  const candidates: DisplayCandidate[] = ids.slice(0, opts.k).map((i) => ({
    id: top[i].id,
    token: labels[i].text,
    prob: probs[i] / kept,
    rawProb: probs[i],
    display: labels[i].display,
    isByte: labels[i].isByte,
  }))
  const first = candidates[0]
  return {
    view,
    fallback: unmatched !== '',
    unmatched,
    context,
    partial,
    candidates,
    ghost: first && !first.isByte ? first.token.slice(partial.length) : '',
    topPIndex: topPIndex(
      candidates.map((c) => c.prob),
      opts.topP,
    ),
    keptMass: kept,
    topN: {
      n: top.length,
      coveredMass: sum(top.map((t) => t.prob)),
      approxTemperature: clampT(opts.temperature) !== 1,
    },
  }
}
