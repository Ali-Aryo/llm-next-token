/** Shared types for providers, the worker protocol and the UI. */
import type { Variant } from './variants.ts'

/** A next-token candidate. `token` is the decoded string, including any leading space. */
export type Candidate = { id: number | null; token: string; prob: number }

/** Candidate plus what the UI needs to draw it. */
export interface DisplayCandidate extends Candidate {
  /** Readable label: ␣ for spaces, ↵ for newlines, ⟨E2 80⟩ for byte fragments. */
  display: string
  isByte: boolean
  /** Probability before renormalising over the partial-word matches (= prob in the 'next' view). */
  rawProb: number
}

export interface TokenPiece {
  id: number
  piece: string
  display: string
  isByte: boolean
}

/**
 * 'completing' — the user is mid-word: bars show only tokens that start with
 *   the partial word, renormalised, predicted from the text before it.
 * 'next' — the word looks finished (or nothing matched): bars show the
 *   unfiltered next token after the full text.
 */
export type PredictView = 'completing' | 'next'

export interface PredictOptions {
  temperature: number
  topP: number
  k: number
}

export interface PredictResult {
  view: PredictView
  /** True when nothing in the vocab extended the partial word, so we fell back to 'next'. */
  fallback: boolean
  /** The partial word that no token matched (only set when `fallback`). */
  unmatched: string
  /** The exact text the model was run on. */
  context: string
  /** Filter prefix ('' in the 'next' view). */
  partial: string
  candidates: DisplayCandidate[]
  /** Text to show after the caret (top candidate minus the partial prefix). */
  ghost: string
  /** Index in `candidates` where cumulative probability reaches top-p; -1 = beyond the list. */
  topPIndex: number
  /** Probability mass (before renormalising) of all tokens that matched the partial word. */
  keptMass: number
}

/** One column in the UI. Stage 2 adds local llama-server providers behind this interface. */
export interface Provider {
  name: string
  available(): Promise<boolean>
  getNextTokens(text: string, opts: { temperature: number; k: number }): Promise<Candidate[]>
  tokenize(text: string): Promise<{ id: number; piece: string }[]>
}

// ---- Worker protocol -------------------------------------------------------

export type WorkerRequest =
  | { type: 'load'; variant: Variant }
  | { type: 'predict'; reqId: number; text: string; opts: PredictOptions }

export interface LoadProgress {
  /** Bytes downloaded so far, across all files. */
  loaded: number
  /** Total bytes expected, when known (0 = unknown). */
  total: number
  /** File currently loading, for the status line. */
  file?: string
}

export interface Timings {
  /** Model forward passes run for this request (0 = served from cache). */
  forwards: number
  forwardMs: number
  totalMs: number
}

export type WorkerResponse =
  | { type: 'progress'; progress: LoadProgress }
  | { type: 'ready'; device: string; dtype: string; loadMs: number }
  | { type: 'error'; reqId?: number; message: string }
  | {
      type: 'result'
      reqId: number
      text: string
      opts: PredictOptions
      result: PredictResult
      tokens: TokenPiece[]
      timings: Timings
    }
