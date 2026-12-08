import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { friendlyModelName } from './modelNames.ts'

describe('friendlyModelName', () => {
  it('tidies the models the setup guide recommends', () => {
    assert.equal(friendlyModelName('Qwen2.5-3B'), 'Qwen2.5 3B')
    assert.equal(friendlyModelName('Qwen2.5-7B'), 'Qwen2.5 7B')
    assert.equal(friendlyModelName('gemma-3-4b-pt'), 'Gemma 3 4B')
  })

  it('flags chat-tuned builds', () => {
    assert.equal(friendlyModelName('gemma-2-9b-it'), 'Gemma 2 9B (chat)')
    assert.equal(friendlyModelName('qwen2.5-1.5b-instruct'), 'Qwen2.5 1.5B (chat)')
    assert.equal(friendlyModelName('Meta-Llama-3.1-8B-Instruct'), 'Llama 3.1 8B (chat)')
    assert.equal(friendlyModelName('Qwen3-4B-Base'), 'Qwen3 4B')
  })

  it('leaves anything else alone', () => {
    assert.equal(friendlyModelName('qwen-small'), 'qwen-small')
    assert.equal(friendlyModelName('localhost:8080'), 'localhost:8080')
    assert.equal(friendlyModelName(''), '')
  })
})
