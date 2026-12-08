import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { clampT, softmax, T_MAX, T_MIN, topK, topPIndex } from './math.ts'

describe('clampT', () => {
  it('clamps to [T_MIN, T_MAX] and defaults non-finite to 1', () => {
    assert.equal(clampT(0), T_MIN)
    assert.equal(clampT(99), T_MAX)
    assert.equal(clampT(0.7), 0.7)
    assert.equal(clampT(Number.NaN), 1)
  })
})

describe('softmax', () => {
  it('sums to 1 and preserves order', () => {
    const p = softmax(new Float32Array([1, 2, 3, 0.5]))
    assert.ok(Math.abs(p.reduce((a, b) => a + b, 0) - 1) < 1e-12)
    assert.ok(p[2] > p[1] && p[1] > p[0] && p[0] > p[3])
  })

  it('is stable for huge logits', () => {
    const p = softmax(new Float32Array([1000, 1001, 1002]))
    assert.ok(p.every(Number.isFinite))
    assert.ok(Math.abs(p[2] - 0.6652409557748219) < 1e-9)
  })

  it('low temperature sharpens, high temperature flattens', () => {
    const logits = [1, 2, 3]
    const cold = softmax(logits, 0.1)
    const warm = softmax(logits, 1)
    const hot = softmax(logits, 2.5)
    assert.ok(cold[2] > warm[2] && warm[2] > hot[2])
    assert.ok(cold[2] > 0.999)
  })
})

describe('topK', () => {
  it('matches a full sort on random data', () => {
    let seed = 42
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31)
    const values = Float64Array.from({ length: 5000 }, rand)
    const expected = [...values.keys()].sort((a, b) => values[b] - values[a]).slice(0, 20)
    assert.deepEqual(topK(values, 20), expected)
  })

  it('respects the keep filter', () => {
    const values = [5, 4, 3, 2, 1]
    assert.deepEqual(
      topK(values, 2, (i) => i % 2 === 1),
      [1, 3],
    )
  })

  it('breaks ties by lower index and handles k > n', () => {
    assert.deepEqual(topK([1, 3, 3, 2], 10), [1, 2, 3, 0])
    assert.deepEqual(topK([1, 2], 0), [])
  })
})

describe('topPIndex', () => {
  it('returns the first index where the cumulative probability reaches p', () => {
    assert.equal(topPIndex([0.5, 0.3, 0.1, 0.1], 0.5), 0)
    assert.equal(topPIndex([0.5, 0.3, 0.1, 0.1], 0.8), 1)
    assert.equal(topPIndex([0.5, 0.3, 0.1, 0.1], 0.85), 2)
    assert.equal(topPIndex([0.5, 0.3, 0.1, 0.1], 1), 3)
  })

  it('returns -1 when the shown items never reach p', () => {
    assert.equal(topPIndex([0.2, 0.1], 0.9), -1)
  })
})
