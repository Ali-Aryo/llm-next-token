/**
 * One llama-server endpoint: cached top-N lookups plus the shared top-N
 * pipeline. Typing inside a word reuses the cached context, so only word
 * boundaries cost a server call, and moving a slider costs none.
 */
import { getProps, getTopN, LlamaError, tokenize } from './llamaApi.ts'
import { LRU } from './lru.ts'
import { predictFromTopN } from './topN.ts'
import type { PredictOptions, PredictResult, TokenPiece, TopToken } from './types.ts'

/** Tokens requested per call. 20 are shown; the rest widen the partial-word search. */
export const LOCAL_N_PROBS = 100

export interface LocalRequest {
  text: string
  opts: PredictOptions
}

export interface LocalResponse {
  text: string
  opts: PredictOptions
  result: PredictResult
  tokens: TokenPiece[]
  /** Server calls made for this request (0 = all cached) and wall time. */
  calls: number
  ms: number
}

export class LlamaClient {
  readonly url: string
  private readonly topCache = new LRU<string, TopToken[]>(64)
  private readonly tokCache = new LRU<string, TokenPiece[]>(16)
  private calls = 0
  /** The model's start-of-text token as text, fetched once (null = none / unknown). */
  private bos: Promise<string | null> | null = null
  /**
   * Once a context overflowed the server's n_ctx, contexts at least that long
   * (in characters) skip the doomed text request and go straight to token ids.
   */
  private overflow: { chars: number; nCtx: number } | null = null

  constructor(url: string) {
    this.url = url
  }

  private async top(context: string): Promise<TopToken[]> {
    const hit = this.topCache.get(context)
    if (hit) return hit
    const list = await this.fetchTop(context)
    this.topCache.set(context, list)
    return list
  }

  private async fetchTop(context: string): Promise<TopToken[]> {
    if (this.overflow && context.length >= this.overflow.chars) {
      return this.fetchTruncated(context, this.overflow.nCtx)
    }
    this.calls++
    try {
      return await getTopN(this.url, context, LOCAL_N_PROBS)
    } catch (err) {
      if (!(err instanceof LlamaError)) throw err
      // Empty context: models without an automatic BOS (e.g. Qwen) evaluate
      // nothing and return no probabilities. Start from the model's own
      // start-of-text token instead, like GPT-2's <|endoftext|>.
      if (context === '' && err.kind === 'format') {
        const bos = await this.bosToken()
        if (bos === null) throw err
        this.calls++
        return getTopN(this.url, bos, LOCAL_N_PROBS)
      }
      // Longer than the server's context (-c): keep the most recent tokens, as GPT-2 does.
      if (err.errorType === 'exceed_context_size_error' && err.nCtx) {
        if (!this.overflow || context.length < this.overflow.chars) {
          this.overflow = { chars: context.length, nCtx: err.nCtx }
        }
        return this.fetchTruncated(context, err.nCtx)
      }
      throw err
    }
  }

  private async fetchTruncated(context: string, nCtx: number): Promise<TopToken[]> {
    this.calls += 2
    const ids = (await tokenize(this.url, context)).map((t) => t.id)
    // A few tokens of headroom for the one generated token and any BOS.
    return getTopN(this.url, ids.slice(-(nCtx - 8)), LOCAL_N_PROBS)
  }

  private bosToken(): Promise<string | null> {
    this.bos ??= getProps(this.url).then(
      (p) => p.bosToken,
      () => null,
    )
    return this.bos
  }

  private async tokens(text: string): Promise<TokenPiece[]> {
    if (text === '') return []
    const hit = this.tokCache.get(text)
    if (hit) return hit
    this.calls++
    const list = await tokenize(this.url, text)
    this.tokCache.set(text, list)
    return list
  }

  async predict({ text, opts }: LocalRequest): Promise<LocalResponse> {
    const t0 = performance.now()
    const callsBefore = this.calls
    const [result, tokens] = await Promise.all([
      predictFromTopN(text, opts, (ctx) => this.top(ctx)),
      this.tokens(text),
    ])
    return { text, opts, result, tokens, calls: this.calls - callsBefore, ms: performance.now() - t0 }
  }

  /** Drop cached answers, e.g. after the server restarts with another model. */
  clear(): void {
    this.topCache.clear()
    this.tokCache.clear()
    this.bos = null
    this.overflow = null
  }
}
