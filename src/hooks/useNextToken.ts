import { useEffect, useState } from 'react'
import { EDITOR_LANE, getGpt2Client } from '../model/gpt2Client.ts'
import type {
  LoadProgress,
  PredictOptions,
  PredictResult,
  Timings,
  TokenPiece,
} from '../model/types.ts'

export type ModelStatus = 'loading' | 'ready' | 'error'

export interface NextTokenState {
  status: ModelStatus
  progress: LoadProgress | null
  error: string | null
  device: string | null
  /** Latest applied result, and the text/options it was computed for. */
  result: PredictResult | null
  resultText: string | null
  resultOpts: PredictOptions | null
  tokens: TokenPiece[]
  timings: Timings | null
}

const initial: NextTokenState = {
  status: 'loading',
  progress: null,
  error: null,
  device: null,
  result: null,
  resultText: null,
  resultOpts: null,
  tokens: [],
  timings: null,
}

/** Live GPT-2 predictions for `text`. Results may lag the text by one request. */
export function useNextToken(text: string, opts: PredictOptions): NextTokenState {
  const [state, setState] = useState<NextTokenState>(initial)

  useEffect(
    () =>
      getGpt2Client().subscribe((msg, lane) => {
        // Other lanes (How It Works cards) have their own hooks.
        if (lane !== null && lane !== EDITOR_LANE) return
        switch (msg.type) {
          case 'progress':
            setState((s) => ({ ...s, progress: msg.progress }))
            break
          case 'ready':
            setState((s) => ({ ...s, status: 'ready', device: `${msg.device} · ${msg.dtype}` }))
            break
          case 'error':
            // A failed load is fatal; a failed prediction just shows a message.
            setState((s) => ({
              ...s,
              status: s.status === 'ready' ? 'ready' : 'error',
              error: msg.message,
            }))
            break
          case 'result':
            setState((s) => ({
              ...s,
              status: 'ready',
              error: null,
              result: msg.result,
              resultText: msg.text,
              resultOpts: msg.opts,
              tokens: msg.tokens,
              timings: msg.timings,
            }))
            break
        }
      }),
    [],
  )

  const { temperature, topP, k } = opts
  useEffect(() => {
    getGpt2Client().request(text, { temperature, topP, k })
  }, [text, temperature, topP, k])

  return state
}
