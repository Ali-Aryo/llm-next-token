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
  /**
   * Set only for top-N providers (llama-server), which return the N most likely
   * tokens instead of the full vocab. Unset = exact, full-vocab result (GPT-2).
   */
  topN?: TopNInfo
}

export interface TopNInfo {
  /** How many tokens the server returned (the search space for the partial-word filter). */
  n: number
  /** Raw probability (T = 1) covered by those N tokens. */
  coveredMass: number
  /** True when temperature ≠ 1, so the shown numbers are estimated from the top N. */
  approxTemperature: boolean
}

/** One of the N most likely tokens from a top-N provider. `prob` is the raw T = 1 probability. */
export interface TopToken {
  id: number | null
  /** Decoded text, including any leading space ('�' inside for byte fragments). */
  token: string
  /** Raw bytes when the server provides them, so byte fragments can be labelled honestly. */
  bytes: number[] | null
  prob: number
}

/** What a column header needs to describe its model. */
export interface ColumnInfo {
  name: string
  where: 'browser' | 'local'
  /** Vocabulary size, when known (used in copy like "top 20 of 151,665"). */
  vocabSize: number | null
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
  /** Tokens only, no forward pass (the How It Works tokenizer card). */
  | { type: 'tokenize'; reqId: number; text: string }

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
  | { type: 'tokens'; reqId: number; text: string; tokens: TokenPiece[] }
