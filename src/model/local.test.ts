import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { labelFromBytes, visibleWhitespace } from './bytes.ts'
import { Coalescer } from './coalesce.ts'
import { loadEndpoints, normalizeEndpointUrl, saveEndpoints } from './endpoints.ts'
import {
  LlamaError,
  parseCompletionTopN,
  parseModels,
  parseProps,
  parseTokenize,
  prettyModelName,
} from './llamaApi.ts'
import { predictFromTopN, temperTopN } from './topN.ts'
import type { TopToken } from './types.ts'
import completionFixture from './fixtures/llama-completion.json' with { type: 'json' }
import tokenizeFixture from './fixtures/llama-tokenize.json' with { type: 'json' }

const close = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps
const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

describe('visibleWhitespace', () => {
  it('never leaves a label blank', () => {
    assert.equal(visibleWhitespace(' a\n\t'), '␣a↵⇥')
    assert.equal(visibleWhitespace('\u00a0'), '⍽')
    assert.equal(visibleWhitespace('a\r\nb\r'), 'a↵b␍')
    assert.equal(visibleWhitespace('\u200b'), '⟨U+200B⟩')
    assert.equal(visibleWhitespace('\u3000x'), '⟨U+3000⟩x')
  })
})

describe('labelFromBytes', () => {
  it('decodes valid UTF-8 with visible whitespace', () => {
    assert.deepEqual(labelFromBytes([0x20, 0x6d, 0x6f, 0x6d]), {
      text: ' mom',
      display: '␣mom',
      isByte: false,
    })
  })
  it('shows incomplete characters as hex, keeping a leading space', () => {
    const l = labelFromBytes([0x20, 0xe2, 0x80])
    assert.equal(l.display, '␣⟨E2 80⟩')
    assert.equal(l.isByte, true)
    assert.ok(l.text.includes('�'))
  })
})

describe('temperTopN', () => {
  const p = [0.5, 0.2, 0.1, 0.05] // covers 0.85

  it('is exact (unchanged) at T = 1', () => {
    assert.deepEqual(temperTopN(p, 1), p)
  })
  it('keeps the order and never exceeds 100% at any T', () => {
    for (const t of [0.05, 0.3, 0.7, 1.5, 2.5]) {
      const q = temperTopN(p, t)
      assert.ok(total(q) <= 1 + 1e-12, `T=${t} sum`)
      for (let i = 1; i < q.length; i++) assert.ok(q[i - 1] >= q[i], `T=${t} order`)
    }
  })
  it('lets the favourite take almost everything at very low T', () => {
    // The unseen rest is no likelier than the last shown token, so it vanishes too.
    assert.ok(temperTopN(p, 0.05)[0] > 0.999)
  })
  it('equals plain softmax when the N tokens are the whole vocabulary', () => {
    const full = [0.6, 0.3, 0.1]
    const q = temperTopN(full, 0.5)
    const z = full.reduce((a, x) => a + x ** 2, 0)
    full.forEach((x, i) => assert.ok(close(q[i], x ** 2 / z, 1e-12)))
  })
  it('matches softmax exactly when the unseen rest really is flat at p_N', () => {
    // 3 shown tokens + 2 unseen tokens of 0.05 each (= p_N).
    const all = [0.5, 0.35, 0.05, 0.05, 0.05]
    const q = temperTopN(all.slice(0, 3), 2)
    const z = all.reduce((a, x) => a + Math.sqrt(x), 0)
    q.forEach((x, i) => assert.ok(close(x, Math.sqrt(all[i]) / z, 1e-12)))
  })
  it('sharpens below 1 and flattens above 1', () => {
    assert.ok(temperTopN(p, 0.5)[0] > p[0])
    assert.ok(temperTopN(p, 2)[0] < p[0])
  })
  it('does not underflow at the lowest temperature', () => {
    const q = temperTopN([0.4, 1e-30, 1e-40], 0.05)
    assert.ok(q.every(Number.isFinite))
    assert.ok(close(q[0], 1, 1e-12))
  })
  it('tolerates zero probabilities', () => {
    const q = temperTopN([0.5, 0], 0.5)
    assert.ok(q.every(Number.isFinite))
    assert.equal(q[1], 0)
    assert.deepEqual(temperTopN([0, 0], 0.5), [0, 0])
  })
})

describe('predictFromTopN', () => {
  const tok = (token: string, prob: number, id = 0): TopToken => ({ id, token, bytes: null, prob })
  // What the fake server "predicts" after each context (top-N only, like llama-server).
  const table: Record<string, TopToken[]> = {
    'I love': [tok(' my', 0.6, 1), tok(' you', 0.2, 2), tok(' the', 0.1, 3)],
    'I love my': [tok(' mom', 0.4, 4), tok(' money', 0.2, 5), tok(' m', 0.05, 6), tok(' cat', 0.2, 7)],
    'I love my mom': [tok(' and', 0.5, 8), tok('.', 0.3, 9)],
    'I love my x': [tok('-', 0.7, 10), tok(' ray', 0.1, 11)],
    '': [tok('The', 0.3, 12), tok('I', 0.2, 13)],
  }
  const opts = { temperature: 1, topP: 0.9, k: 20 }
  const getTopN = async (ctx: string) => {
    const l = table[ctx]
    if (!l) throw new Error(`no fake top-N for ${JSON.stringify(ctx)}`)
    return l
  }

  it('completing: filters the top N by the partial word and renormalises', async () => {
    const r = await predictFromTopN('I love my m', opts, getTopN)
    assert.equal(r.view, 'completing')
    assert.equal(r.context, 'I love my')
    assert.deepEqual(
      r.candidates.map((c) => c.token),
      [' mom', ' money', ' m'],
    )
    assert.ok(close(total(r.candidates.map((c) => c.prob)), 1))
    assert.equal(r.ghost, 'om')
    assert.ok(close(r.keptMass, 0.65))
    assert.equal(r.topN?.n, 4)
    assert.ok(close(r.topN?.coveredMass ?? 0, 0.85))
    assert.equal(r.topN?.approxTemperature, false)
  })

  it('finished word: switches to the next token after the full text', async () => {
    const r = await predictFromTopN('I love my', opts, getTopN)
    assert.equal(r.view, 'next')
    assert.equal(r.fallback, false)
    assert.equal(r.candidates[0].token, ' mom')
    assert.equal(r.ghost, ' mom')
  })

  it('next view keeps raw probabilities (not inflated to 100%)', async () => {
    const r = await predictFromTopN('I love my', opts, getTopN)
    assert.ok(close(total(r.candidates.map((c) => c.prob)), 0.85))
    assert.ok(close(r.candidates[0].prob, 0.4))
  })

  it('no match in the top N: falls back to the full text, flagged', async () => {
    const r = await predictFromTopN('I love my x', opts, getTopN)
    assert.equal(r.view, 'next')
    assert.equal(r.fallback, true)
    assert.equal(r.unmatched, ' x')
    assert.equal(r.candidates[0].token, '-')
  })

  it('empty context at the start of the text', async () => {
    const r = await predictFromTopN('T', opts, getTopN)
    assert.equal(r.view, 'completing')
    assert.equal(r.context, '')
    assert.equal(r.ghost, 'he')
  })

  it('temperature changes the numbers, not the order, and is flagged as estimated', async () => {
    const cold = await predictFromTopN('', { ...opts, temperature: 0.3 }, getTopN)
    const hot = await predictFromTopN('', { ...opts, temperature: 2 }, getTopN)
    assert.deepEqual(
      cold.candidates.map((c) => c.id),
      hot.candidates.map((c) => c.id),
    )
    assert.ok(cold.candidates[0].prob > hot.candidates[0].prob)
    assert.equal(cold.topN?.approxTemperature, true)
  })

  it('never offers a byte fragment as a partial-word match or ghost', async () => {
    const frag: TopToken = { id: 99, token: '�', bytes: [0xe2, 0x80], prob: 0.9 }
    const r = await predictFromTopN('x', opts, async (ctx) =>
      ctx === '' ? [frag, tok('x', 0.05), tok('xy', 0.06)] : [frag],
    )
    assert.equal(r.view, 'completing')
    assert.ok(r.candidates.every((c) => !c.isByte))
    const next = await predictFromTopN('', opts, async () => [frag])
    assert.equal(next.ghost, '')
    assert.equal(next.candidates[0].display, '⟨E2 80⟩')
  })

  it('shows at most k candidates', async () => {
    const many = Array.from({ length: 50 }, (_, i) => tok(` w${i}`, 0.01, i))
    const r = await predictFromTopN('', { ...opts, k: 20 }, async () => many)
    assert.equal(r.candidates.length, 20)
  })
})

describe('llama-server parsers', () => {
  it('reads a real /completion response (Qwen2.5-3B, build b12977)', () => {
    const top = parseCompletionTopN(completionFixture)
    assert.equal(top.length, 20)
    assert.equal(top[0].token, ' Paris')
    assert.deepEqual(top[0].bytes, [32, 80, 97, 114, 105, 115])
    assert.ok(top[0].prob > 0.5 && top[0].prob < 0.52)
    for (let i = 1; i < top.length; i++) assert.ok(top[i - 1].prob >= top[i].prob)
  })

  it('reads a real /tokenize response', () => {
    assert.deepEqual(
      parseTokenize(tokenizeFixture).map((p) => p.display),
      ['un', 'belie', 'vable', '␣café', '␣🙂'],
    )
  })

  it('reads /props for the start-of-text token', () => {
    assert.deepEqual(parseProps({ bos_token: '<|endoftext|>', eos_token: '<|endoftext|>' }), {
      bosToken: '<|endoftext|>',
    })
    assert.deepEqual(parseProps({}), { bosToken: null })
  })

  it('reads the current top_logprobs format', () => {
    const json = {
      content: ' time',
      completion_probabilities: [
        {
          id: 882,
          token: ' time',
          logprob: -0.1,
          bytes: [32, 116, 105, 109, 101],
          top_logprobs: [
            { id: 882, token: ' time', logprob: Math.log(0.9), bytes: [32, 116, 105, 109, 101] },
            { id: 1899, token: ' day', logprob: Math.log(0.05), bytes: [32, 100, 97, 121] },
          ],
        },
      ],
    }
    const top = parseCompletionTopN(json)
    assert.equal(top.length, 2)
    assert.equal(top[0].id, 882)
    assert.ok(close(top[0].prob, 0.9))
    assert.deepEqual(top[1].bytes, [32, 100, 97, 121])
  })

  it('reads the post-sampling top_probs format', () => {
    const top = parseCompletionTopN({
      completion_probabilities: [{ top_probs: [{ id: 1, token: 'a', prob: 0.7, bytes: [97] }] }],
    })
    assert.deepEqual(top, [{ id: 1, token: 'a', bytes: [97], prob: 0.7 }])
  })

  it('reads the legacy probs format (no ids)', () => {
    const top = parseCompletionTopN({
      completion_probabilities: [{ content: ' a', probs: [{ tok_str: ' a', prob: 0.3 }] }],
    })
    assert.deepEqual(top, [{ id: null, token: ' a', bytes: null, prob: 0.3 }])
  })

  it('rejects responses without probabilities', () => {
    assert.throws(() => parseCompletionTopN({ content: 'x' }), LlamaError)
    assert.throws(() => parseCompletionTopN({ completion_probabilities: [{}] }), LlamaError)
  })

  it('reads /tokenize pieces, including byte-array pieces', () => {
    const pieces = parseTokenize({
      tokens: [
        { id: 9707, piece: 'Hello' },
        { id: 1879, piece: ' world' },
        { id: 145, piece: [0xe2, 0x80] },
      ],
    })
    assert.deepEqual(
      pieces.map((p) => p.display),
      ['Hello', '␣world', '⟨E2 80⟩'],
    )
    assert.equal(pieces[2].isByte, true)
  })

  it('reads /tokenize from builds without piece support', () => {
    assert.deepEqual(parseTokenize({ tokens: [5, 6] })[0], {
      id: 5,
      piece: '',
      display: '#5',
      isByte: false,
    })
  })

  it('prettifies model names from paths, -hf aliases and the -hf cache', () => {
    assert.deepEqual(prettyModelName('mradermacher/Qwen2.5-3B-GGUF:Q4_K_M'), {
      name: 'Qwen2.5-3B',
      quant: 'Q4_K_M',
    })
    assert.deepEqual(prettyModelName('Qwen/Qwen2.5-3B-GGUF'), { name: 'Qwen2.5-3B', quant: null })
    assert.deepEqual(prettyModelName('models/qwen-small.Q8_0.gguf'), {
      name: 'qwen-small',
      quant: 'Q8_0',
    })
    assert.deepEqual(
      prettyModelName('/Users/x/Library/Caches/llama.cpp/mradermacher_Qwen2.5-3B-GGUF_Qwen2.5-3B.Q4_K_M.gguf'),
      { name: 'Qwen2.5-3B', quant: 'Q4_K_M' },
    )
    assert.deepEqual(prettyModelName('C:\\models\\gemma-3-4b-pt-Q8_0.gguf'), {
      name: 'gemma-3-4b-pt',
      quant: 'Q8_0',
    })
    assert.deepEqual(prettyModelName('qwen-small'), { name: 'qwen-small', quant: null })
  })

  it('reads /v1/models', () => {
    const info = parseModels({
      object: 'list',
      data: [{ id: 'Qwen2.5-3B.Q4_K_M.gguf', meta: { n_vocab: 151936 } }],
    })
    assert.equal(info.name, 'Qwen2.5-3B')
    assert.equal(info.vocabSize, 151936)
  })
})

describe('endpoints', () => {
  it('normalises what people type into an origin', () => {
    assert.equal(normalizeEndpointUrl('localhost:8080'), 'http://localhost:8080')
    assert.equal(normalizeEndpointUrl(' http://127.0.0.1:8081/ '), 'http://127.0.0.1:8081')
    assert.equal(normalizeEndpointUrl('http://localhost:8080/completion'), 'http://localhost:8080')
    assert.equal(normalizeEndpointUrl('https://box.local:9000'), 'https://box.local:9000')
  })
  it('rejects unusable input', () => {
    for (const bad of ['', '   ', 'ftp://localhost', 'javascript:alert(1)', 'http://user:pw@localhost:1', 'http://']) {
      assert.equal(normalizeEndpointUrl(bad), null, bad)
    }
  })
  it('round-trips through storage, dropping junk and duplicates', () => {
    const mem = new Map<string, string>()
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
    }
    saveEndpoints(storage, [{ url: 'http://localhost:8080' }])
    assert.deepEqual(loadEndpoints(storage), [{ url: 'http://localhost:8080' }])
    mem.set('ntv.localEndpoints.v1', JSON.stringify([{ url: 'localhost:8080' }, { url: 'http://localhost:8080/' }, 7, { url: 'ftp://x' }]))
    assert.deepEqual(loadEndpoints(storage), [{ url: 'http://localhost:8080' }])
  })
  it('survives missing or throwing storage', () => {
    assert.deepEqual(loadEndpoints(undefined), [])
    const throwing = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    }
    assert.deepEqual(loadEndpoints(throwing), [])
    assert.doesNotThrow(() => saveEndpoints(throwing, []))
  })
})

describe('Coalescer', () => {
  it('runs one job at a time and skips superseded requests', async () => {
    const started: number[] = []
    const delivered: number[] = []
    const gates = new Map<number, () => void>()
    const c = new Coalescer<number, number>(
      (n) => {
        started.push(n)
        return new Promise((resolve) => gates.set(n, () => resolve(n * 10)))
      },
      { onResult: (_, res) => delivered.push(res), onError: () => assert.fail('no errors expected') },
    )
    c.request(1)
    c.request(2) // superseded by 3 before 1 finishes
    c.request(3)
    assert.deepEqual(started, [1])
    gates.get(1)?.()
    await new Promise((r) => setTimeout(r, 0))
    assert.deepEqual(started, [1, 3])
    gates.get(3)?.()
    await new Promise((r) => setTimeout(r, 0))
    assert.deepEqual(delivered, [10, 30])
  })

  it('reports errors and keeps going', async () => {
    const errors: number[] = []
    const results: number[] = []
    const c = new Coalescer<number, number>(
      async (n) => {
        if (n === 1) throw new Error('boom')
        return n
      },
      { onResult: (_, r) => results.push(r), onError: (req) => errors.push(req) },
    )
    c.request(1)
    await new Promise((r) => setTimeout(r, 0))
    c.request(2)
    await new Promise((r) => setTimeout(r, 0))
    assert.deepEqual(errors, [1])
    assert.deepEqual(results, [2])
  })

  it('stops delivering after dispose', async () => {
    const results: number[] = []
    const c = new Coalescer<number, number>(async (n) => n, {
      onResult: (_, r) => results.push(r),
      onError: () => {},
    })
    c.request(1)
    c.dispose()
    await new Promise((r) => setTimeout(r, 0))
    assert.deepEqual(results, [])
  })
})
