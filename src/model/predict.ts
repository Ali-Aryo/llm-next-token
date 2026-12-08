/**
 * The next-token pipeline, independent of how logits are produced.
 * The worker injects a transformers.js forward pass; tests inject fakes;
 * the verify script reuses `prepareInputIds` so its context matches the app's.
 *
 * Order of operations (exact, over the full vocab):
 *   logits → /T → softmax → filter by partial word → renormalise → top-k
 */
import type { Vocab } from './bytes.ts'
import { softmax, topK, topPIndex } from './math.ts'
import type { DisplayCandidate, PredictOptions, PredictResult, PredictView } from './types.ts'

/** GPT-2's <|endoftext|>, used as the context when the text is empty. */
export const BOS_ID = 50256
/** GPT-2's context window (n_positions). Longer inputs keep the last 1024 tokens. */
export const MAX_CONTEXT_TOKENS = 1024

/** Token ids the model actually sees for a context string's encoding. */
export function prepareInputIds(ids: readonly number[]): number[] {
  if (ids.length === 0) return [BOS_ID]
  return ids.length > MAX_CONTEXT_TOKENS ? ids.slice(-MAX_CONTEXT_TOKENS) : [...ids]
}

/**
 * The trailing "pre-token" the user may still be typing, following GPT-2's
 * pre-tokenizer: a contraction ('s 't 're 've 'm 'll 'd), or an optional single
 * space plus a run of letters, digits or other symbols, or a lone trailing space.
 * Anything else (e.g. text ending in "\n") yields an empty partial.
 */
const PARTIAL_RE = /(?:'(?:s|t|re|ve|m|ll|d)| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+| |)$/u

export function splitContext(text: string): { context: string; partial: string } {
  const m = PARTIAL_RE.exec(text)
  // The regex always matches (empty alternative), but keep TS and readers happy.
  const start = m ? m.index : text.length
  return { context: text.slice(0, start), partial: text.slice(start) }
}

export type GetLogits = (context: string) => Promise<ArrayLike<number>>

export async function predict(
  text: string,
  opts: PredictOptions,
  vocab: Vocab,
  getLogits: GetLogits,
): Promise<PredictResult> {
  const { context, partial } = splitContext(text)

  if (partial !== '') {
    const probs = softmax(await getLogits(context), opts.temperature)
    const n = Math.min(probs.length, vocab.decoded.length)
    const keep = new Uint8Array(n)
    let kept = 0
    for (let id = 0; id < n; id++) {
      if (vocab.decoded[id].startsWith(partial)) {
        keep[id] = 1
        kept += probs[id]
      }
    }

    if (kept > 0) {
      const ids = topK(probs.subarray(0, n), opts.k, (i) => keep[i] === 1)
      // If the most likely match is exactly what was typed, the word looks
      // finished: show what comes *after* it instead.
      if (vocab.decoded[ids[0]] !== partial) {
        return build('completing', '', context, partial, ids, probs, kept, vocab, opts)
      }
      return nextView(text, '', vocab, opts, getLogits)
    }
    return nextView(text, partial, vocab, opts, getLogits)
  }
  return nextView(text, '', vocab, opts, getLogits)
}

/** `unmatched` = the partial word nothing matched ('' when this isn't a fallback). */
async function nextView(
  text: string,
  unmatched: string,
  vocab: Vocab,
  opts: PredictOptions,
  getLogits: GetLogits,
): Promise<PredictResult> {
  const probs = softmax(await getLogits(text), opts.temperature)
  const ids = topK(probs, opts.k)
  return build('next', unmatched, text, '', ids, probs, 1, vocab, opts)
}

function build(
  view: PredictView,
  unmatched: string,
  context: string,
  partial: string,
  ids: number[],
  probs: Float64Array,
  kept: number,
  vocab: Vocab,
  opts: PredictOptions,
): PredictResult {
  const candidates: DisplayCandidate[] = ids.map((id) => ({
    id,
    token: vocab.decoded[id],
    prob: probs[id] / kept,
    rawProb: probs[id],
    display: vocab.display[id],
    isByte: vocab.isByte[id] === 1,
  }))
  const top = candidates[0]
  // A byte fragment can't be shown as text, so it gets no ghost.
  const ghost = top && !top.isByte ? top.token.slice(partial.length) : ''
  return {
    view,
    fallback: unmatched !== '',
    unmatched,
    context,
    partial,
    candidates,
    ghost,
    topPIndex: topPIndex(
      candidates.map((c) => c.prob),
      opts.topP,
    ),
    keptMass: kept,
  }
}
