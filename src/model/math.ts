/**
 * Pure numeric helpers. No DOM, no transformers.js — imported by the worker,
 * the unit tests and the Node verify script so all three share one code path.
 */

export const T_MIN = 0.05
export const T_MAX = 2.5

/** Clamp temperature to a range where softmax stays meaningful. */
export function clampT(t: number): number {
  if (!Number.isFinite(t)) return 1
  return Math.min(T_MAX, Math.max(T_MIN, t))
}

/**
 * softmax(logits / T) over the full vocabulary.
 * Subtracts the max logit first for numerical stability; accumulates in float64.
 */
export function softmax(logits: ArrayLike<number>, temperature = 1): Float64Array {
  const t = clampT(temperature)
  const n = logits.length
  const out = new Float64Array(n)
  let max = -Infinity
  for (let i = 0; i < n; i++) if (logits[i] > max) max = logits[i]
  let sum = 0
  for (let i = 0; i < n; i++) {
    const e = Math.exp((logits[i] - max) / t)
    out[i] = e
    sum += e
  }
  for (let i = 0; i < n; i++) out[i] /= sum
  return out
}

/**
 * Indices of the k largest values, sorted descending (ties → lower index first).
 * Single pass with a size-k min-heap: O(n log k), no full sort of the vocab.
 * `keep(i)` optionally restricts which indices are eligible.
 */
export function topK(
  values: ArrayLike<number>,
  k: number,
  keep?: (i: number) => boolean,
): number[] {
  if (k <= 0) return []
  const heap: number[] = [] // min-heap of indices, ordered by `worse`

  // a is "worse" than b if smaller value, or equal value and higher index.
  const worse = (a: number, b: number) =>
    values[a] < values[b] || (values[a] === values[b] && a > b)

  const siftUp = (i: number) => {
    while (i > 0) {
      const p = (i - 1) >> 1
      if (!worse(heap[i], heap[p])) break
      ;[heap[i], heap[p]] = [heap[p], heap[i]]
      i = p
    }
  }
  const siftDown = (i: number) => {
    const n = heap.length
    for (;;) {
      const l = 2 * i + 1
      const r = l + 1
      let m = i
      if (l < n && worse(heap[l], heap[m])) m = l
      if (r < n && worse(heap[r], heap[m])) m = r
      if (m === i) break
      ;[heap[i], heap[m]] = [heap[m], heap[i]]
      i = m
    }
  }

  for (let i = 0; i < values.length; i++) {
    if (keep && !keep(i)) continue
    if (heap.length < k) {
      heap.push(i)
      siftUp(heap.length - 1)
    } else if (worse(heap[0], i)) {
      heap[0] = i
      siftDown(0)
    }
  }
  return heap.sort((a, b) => (worse(a, b) ? 1 : worse(b, a) ? -1 : 0))
}

/**
 * Index of the first item (in a list sorted descending) at which the cumulative
 * probability reaches `p`. The nucleus is items [0..index]. Returns -1 if the
 * list never reaches `p` (the cutoff lies beyond the items shown).
 */
export function topPIndex(sortedProbs: ArrayLike<number>, p: number): number {
  let cum = 0
  for (let i = 0; i < sortedProbs.length; i++) {
    cum += sortedProbs[i]
    // Small epsilon so p = 1.0 is reachable despite float rounding.
    if (cum >= p - 1e-9) return i
  }
  return -1
}
