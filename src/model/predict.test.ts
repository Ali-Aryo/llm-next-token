import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildVocab, labelToken, rawPieceToBytes } from './bytes.ts'
import { LRU } from './lru.ts'
import { BOS_ID, MAX_CONTEXT_TOKENS, predict, prepareInputIds, splitContext } from './predict.ts'

describe('splitContext', () => {
  const cases: [string, string, string][] = [
    // [text, context, partial] — the first four are the examples from the spec
    ['I love my m', 'I love my', ' m'],
    ['I love my ', 'I love my', ' '],
    ['I love my', 'I love', ' my'],
    ['hello', '', 'hello'],
    ['', '', ''],
    // GPT-2's pre-tokenizer never merges newlines or punctuation with letters
    ['Hello\nW', 'Hello\n', 'W'],
    ['Hello\n', 'Hello\n', ''],
    ['Hello,wor', 'Hello,', 'wor'],
    ['Hello, wor', 'Hello,', ' wor'],
    ['Wait...', 'Wait', '...'],
    ['I love my  ', 'I love my ', ' '],
    ['in 202', 'in', ' 202'],
    ["don'", 'don', "'"],
    ["I'm", 'I', "'m"],
    ['café', '', 'café'],
  ]
  for (const [text, context, partial] of cases) {
    it(JSON.stringify(text), () => {
      assert.deepEqual(splitContext(text), { context, partial })
    })
  }
})

describe('prepareInputIds', () => {
  it('uses <|endoftext|> for an empty context', () => {
    assert.deepEqual(prepareInputIds([]), [BOS_ID])
  })
  it('keeps the last MAX_CONTEXT_TOKENS tokens', () => {
    const ids = Array.from({ length: MAX_CONTEXT_TOKENS + 5 }, (_, i) => i)
    const out = prepareInputIds(ids)
    assert.equal(out.length, MAX_CONTEXT_TOKENS)
    assert.equal(out[0], 5)
  })
})

describe('bytes', () => {
  it('maps GPT-2 byte chars back to bytes', () => {
    assert.deepEqual(rawPieceToBytes('Ġm'), [0x20, 0x6d])
    assert.deepEqual(rawPieceToBytes('âĢ'), [0xe2, 0x80])
    assert.equal(rawPieceToBytes('€'), null) // not a GPT-2 byte char
  })
  it('labels tokens readably', () => {
    assert.deepEqual(labelToken(' mom', 'Ġmom'), { display: '␣mom', isByte: false })
    assert.deepEqual(labelToken('\n', 'Ċ'), { display: '↵', isByte: false })
    assert.deepEqual(labelToken('�', 'âĢ'), { display: '⟨E2 80⟩', isByte: true })
    assert.deepEqual(labelToken(' �', 'ĠâĢ'), { display: '␣⟨E2 80⟩', isByte: true })
  })
})

describe('LRU', () => {
  it('evicts the least recently used entry', () => {
    const c = new LRU<string, number>(2)
    c.set('a', 1)
    c.set('b', 2)
    c.get('a')
    c.set('c', 3)
    assert.equal(c.get('b'), undefined)
    assert.equal(c.get('a'), 1)
    assert.equal(c.size, 2)
  })
})

describe('predict', () => {
  // Tiny fake vocab; raw pieces use GPT-2's byte chars (Ġ = space).
  const decoded = [' m', ' mom', ' money', ' my', ' cat', '!', ' is', ' dog']
  const raw = ['Ġm', 'Ġmom', 'Ġmoney', 'Ġmy', 'Ġcat', '!', 'Ġis', 'Ġdog']
  const vocab = buildVocab(decoded, raw)
  const opts = { temperature: 1, topP: 0.9, k: 5 }

  // Logits per context: what the fake model "thinks" comes next.
  const table: Record<string, number[]> = {
    'I love': [0, 1, 0, 5, 2, 0, 0, 0], // ' my' is most likely
    'I love my': [1, 4, 3, 0, 2, 0, 0, 1], // ' mom' beats ' money'
    'I love my mom': [0, 0, 0, 0, 0, 3, 4, 0], // ' is' then '!'
    'I love my x': [0, 0, 0, 0, 0, 0, 0, 3],
  }
  const calls: string[] = []
  const getLogits = async (ctx: string) => {
    calls.push(ctx)
    const l = table[ctx]
    if (!l) throw new Error(`no fake logits for ${JSON.stringify(ctx)}`)
    return Float32Array.from(l)
  }

  it('completing: filters to tokens extending the partial and renormalises', async () => {
    const r = await predict('I love my m', opts, vocab, getLogits)
    assert.equal(r.view, 'completing')
    assert.equal(r.context, 'I love my')
    assert.equal(r.partial, ' m')
    assert.deepEqual(
      r.candidates.map((c) => c.token),
      [' mom', ' money', ' m', ' my'],
    )
    const sum = r.candidates.reduce((a, c) => a + c.prob, 0)
    assert.ok(Math.abs(sum - 1) < 1e-9)
    assert.equal(r.ghost, 'om')
    assert.ok(r.keptMass < 1 && r.keptMass > 0)
  })

  it('finished word: switches to the next-token view on the full text', async () => {
    const r = await predict('I love my', opts, vocab, getLogits)
    assert.equal(r.view, 'next')
    assert.equal(r.fallback, false)
    assert.equal(r.context, 'I love my')
    assert.equal(r.candidates[0].token, ' mom')
    assert.equal(r.ghost, ' mom')
  })

  it('no match: falls back to the full text, flagged', async () => {
    const r = await predict('I love my x', opts, vocab, getLogits)
    assert.equal(r.view, 'next')
    assert.equal(r.fallback, true)
    assert.equal(r.unmatched, ' x')
    assert.equal(r.candidates[0].token, ' dog')
  })

  it('top-p index is computed on the shown (renormalised) list', async () => {
    const r = await predict('I love my mom', { ...opts, topP: 0.5 }, vocab, getLogits)
    assert.equal(r.candidates[0].token, ' is')
    assert.equal(r.topPIndex, 0)
  })

  it('temperature changes probabilities but not the order', async () => {
    const cold = await predict('I love my m', { ...opts, temperature: 0.3 }, vocab, getLogits)
    const hot = await predict('I love my m', { ...opts, temperature: 2 }, vocab, getLogits)
    assert.deepEqual(
      cold.candidates.map((c) => c.id),
      hot.candidates.map((c) => c.id),
    )
    assert.ok(cold.candidates[0].prob > hot.candidates[0].prob)
  })
})
