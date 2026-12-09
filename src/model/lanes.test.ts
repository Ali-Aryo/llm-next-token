import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { LaneQueue } from './lanes.ts'

describe('LaneQueue', () => {
  it('keeps only the latest item per lane', () => {
    const q = new LaneQueue<string>()
    q.put('a', 'a1')
    q.put('a', 'a2')
    assert.equal(q.size, 1)
    assert.deepEqual(q.take(), { lane: 'a', item: 'a2' })
    assert.equal(q.take(), null)
  })

  it("never lets one lane replace another's work", () => {
    const q = new LaneQueue<string>(['editor'])
    q.put('editor', 'typed')
    q.put('card', 'demo')
    assert.deepEqual(q.take(), { lane: 'editor', item: 'typed' })
    assert.deepEqual(q.take(), { lane: 'card', item: 'demo' })
  })

  it('serves priority lanes first, then the rest by latest put', () => {
    const q = new LaneQueue<number>(['editor'])
    q.put('b', 1)
    q.put('c', 2)
    q.put('b', 3) // b moves behind c
    q.put('editor', 4)
    assert.deepEqual(
      [q.take(), q.take(), q.take(), q.take()],
      [
        { lane: 'editor', item: 4 },
        { lane: 'c', item: 2 },
        { lane: 'b', item: 3 },
        null,
      ],
    )
  })
})
