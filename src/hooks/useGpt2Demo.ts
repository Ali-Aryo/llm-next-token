import { useEffect, useState } from 'react'
import { getGpt2Client } from '../model/gpt2Client.ts'
import type { PredictOptions, PredictResult, TokenPiece } from '../model/types.ts'

/**
 * Live GPT-2 answers for one How It Works card. Each card has its own lane in
 * the worker client, so it never replaces the Playground's request (which is
 * always served first). `text: null` = don't ask yet (tab not open); the last
 * answer stays until a new one arrives.
 */
export function useGpt2Predict(
  lane: string,
  text: string | null,
  opts: PredictOptions,
): { result: PredictResult | null; text: string | null } {
  const [state, setState] = useState<{ result: PredictResult | null; text: string | null }>({
    result: null,
    text: null,
  })

  useEffect(
    () =>
      getGpt2Client().subscribe((msg, from) => {
        if (from === lane && msg.type === 'result') setState({ result: msg.result, text: msg.text })
      }),
    [lane],
  )

  const { temperature, topP, k } = opts
  useEffect(() => {
    if (text !== null) getGpt2Client().request(text, { temperature, topP, k }, lane)
  }, [lane, text, temperature, topP, k])

  return state
}

/** GPT-2's tokenization of `text` (no model run), for the tokenizer card. */
export function useGpt2Tokens(
  lane: string,
  text: string | null,
): { tokens: TokenPiece[]; text: string | null } {
  const [state, setState] = useState<{ tokens: TokenPiece[]; text: string | null }>({
    tokens: [],
    text: null,
  })

  useEffect(
    () =>
      getGpt2Client().subscribe((msg, from) => {
        if (from === lane && msg.type === 'tokens') setState({ tokens: msg.tokens, text: msg.text })
      }),
    [lane],
  )

  useEffect(() => {
    if (text !== null) getGpt2Client().tokenize(text, lane)
  }, [lane, text])

  return state
}
