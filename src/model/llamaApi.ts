/**
 * Thin client for llama.cpp's `llama-server`. The parsers are pure and accept
 * both the current response format and the older one, so a user's slightly
 * outdated build still works. Everything here runs on the main thread: the
 * server does the heavy lifting.
 */
import { labelFromBytes, visibleWhitespace } from './bytes.ts'
import type { TokenPiece, TopToken } from './types.ts'

export type LlamaErrorKind = 'network' | 'http' | 'format' | 'timeout'

export class LlamaError extends Error {
  readonly kind: LlamaErrorKind
  readonly status: number | null
  /** The server's error type, e.g. "exceed_context_size_error". */
  readonly errorType: string | null
  /** The server's context size, when an error reports it. */
  readonly nCtx: number | null
  constructor(
    kind: LlamaErrorKind,
    message: string,
    extra: { status?: number; errorType?: string | null; nCtx?: number | null } = {},
  ) {
    super(message)
    this.name = 'LlamaError'
    this.kind = kind
    this.status = extra.status ?? null
    this.errorType = extra.errorType ?? null
    this.nCtx = extra.nCtx ?? null
  }
}

// ---- Parsers (pure) ---------------------------------------------------------

type Json = Record<string, unknown>
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const byteArray = (v: unknown): number[] | null =>
  Array.isArray(v) && v.every((b) => Number.isInteger(b) && b >= 0 && b < 256) ? (v as number[]) : null

/**
 * The top-N next-token list from a `/completion` response with `n_probs` set.
 *  - current:      completion_probabilities[0].top_logprobs[] = {id, token, logprob, bytes}
 *  - post-sampling: completion_probabilities[0].top_probs[]   = {id, token, prob, bytes}
 *  - legacy:        completion_probabilities[0].probs[]       = {tok_str, prob}
 */
export function parseCompletionTopN(json: unknown): TopToken[] {
  const first = isObj(json) && Array.isArray(json.completion_probabilities)
    ? json.completion_probabilities[0]
    : undefined
  if (!isObj(first)) throw new LlamaError('format', 'The server sent no token probabilities.')

  const list = first.top_logprobs ?? first.top_probs ?? first.probs
  if (!Array.isArray(list)) throw new LlamaError('format', 'Unrecognised probability format.')

  const out: TopToken[] = []
  for (const e of list) {
    if (!isObj(e)) continue
    const token = typeof e.token === 'string' ? e.token : typeof e.tok_str === 'string' ? e.tok_str : null
    const logprob = num(e.logprob)
    const prob = logprob !== null ? Math.exp(logprob) : num(e.prob)
    if (token === null || prob === null) continue
    out.push({ id: num(e.id), token, bytes: byteArray(e.bytes), prob })
  }
  if (out.length === 0) throw new LlamaError('format', 'The probability list was empty.')
  return out
}

/** `/tokenize` with `with_pieces: true` → labelled pieces. A piece is a string, or bytes for invalid UTF-8. */
export function parseTokenize(json: unknown): TokenPiece[] {
  const tokens = isObj(json) ? json.tokens : undefined
  if (!Array.isArray(tokens)) throw new LlamaError('format', 'Unrecognised /tokenize response.')
  return tokens.map((t): TokenPiece => {
    // Builds without with_pieces support return bare ids.
    if (typeof t === 'number') return { id: t, piece: '', display: `#${t}`, isByte: false }
    const id = isObj(t) ? (num(t.id) ?? -1) : -1
    const piece = isObj(t) ? t.piece : undefined
    const bytes = byteArray(piece)
    if (bytes) {
      const l = labelFromBytes(bytes)
      return { id, piece: l.text, display: l.display, isByte: l.isByte }
    }
    const s = typeof piece === 'string' ? piece : ''
    return { id, piece: s, display: s === '' ? '∅' : visibleWhitespace(s), isByte: s.includes('�') }
  })
}

export interface ServerInfo {
  /** Short display name, e.g. "Qwen2.5-3B". */
  name: string
  /** Quantisation from the file name, e.g. "Q4_K_M", when recognisable. */
  quant: string | null
  /** Raw model id/path from the server, for tooltips. */
  modelId: string
  vocabSize: number | null
}

const QUANT_RE = /[._-]((?:I?Q\d[\w]*)|BF16|F16|F32)$/i

/**
 * Short display name and quantisation from whatever id the server reports:
 *  - "-hf" alias:  "mradermacher/Qwen2.5-3B-GGUF:Q4_K_M"
 *  - file path:    "/models/Qwen2.5-3B.Q4_K_M.gguf", "C:\\models\\gemma-3-4b-pt-Q8_0.gguf"
 *  - old -hf cache: "mradermacher_Qwen2.5-3B-GGUF_Qwen2.5-3B.Q4_K_M.gguf"
 */
export function prettyModelName(id: string): { name: string; quant: string | null } {
  const hf = /^(?!.*\.gguf$)[\w.-]+\/([\w.-]+?)(?:-GGUF)?(?::([\w.-]+))?$/i.exec(id)
  if (hf) return { name: hf[1], quant: hf[2] ? hf[2].toUpperCase() : null }
  let base = id.split(/[\\/]/).pop() ?? id
  base = base.replace(/\.gguf$/i, '')
  // llama.cpp's -hf cache prefixes the file with "<user>_<repo>_".
  const parts = base.split('_')
  const hfIdx = parts.findIndex((p) => /-GGUF$/i.test(p))
  if (hfIdx !== -1 && hfIdx < parts.length - 1) base = parts.slice(hfIdx + 1).join('_')
  const m = QUANT_RE.exec(base)
  return m
    ? { name: base.slice(0, m.index), quant: m[1].toUpperCase() }
    : { name: base || 'Local model', quant: null }
}

/** `/v1/models` → display info. */
export function parseModels(json: unknown): ServerInfo {
  const data = isObj(json) && Array.isArray(json.data) ? json.data : []
  const first = data.find(isObj)
  const modelId = first && typeof first.id === 'string' ? first.id : ''
  const meta = first && isObj(first.meta) ? first.meta : undefined
  return { ...prettyModelName(modelId), modelId, vocabSize: meta ? num(meta.n_vocab) : null }
}

// ---- HTTP -------------------------------------------------------------------

async function call(
  base: string,
  path: string,
  init: RequestInit & { timeoutMs: number },
): Promise<{ status: number; json: unknown }> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), init.timeoutMs)
  let res: Response
  try {
    res = await fetch(base + path, { ...init, signal: ctrl.signal })
  } catch (err) {
    clearTimeout(timer)
    if (ctrl.signal.aborted) throw new LlamaError('timeout', `No answer from ${base} in time.`)
    // CORS, a refused connection, a blocked local-network request and Safari's
    // mixed-content block all surface as the same opaque TypeError.
    throw new LlamaError('network', `Can't reach ${base}. ${err instanceof Error ? err.message : ''}`.trim())
  }
  try {
    const json: unknown = await res.json().catch(() => null)
    return { status: res.status, json }
  } finally {
    clearTimeout(timer)
  }
}

/** A non-200 response → LlamaError, keeping the server's error type and n_ctx when given. */
function httpError(json: unknown, status: number): LlamaError {
  const e = isObj(json) && isObj(json.error) ? json.error : undefined
  const message = e && typeof e.message === 'string' ? e.message : `HTTP ${status}`
  return new LlamaError('http', message, {
    status,
    errorType: e && typeof e.type === 'string' ? e.type : null,
    nCtx: e ? num(e.n_ctx) : null,
  })
}

export type Health = 'ok' | 'loading'

/** 200 → ready, 503 → still loading the model. Throws LlamaError when unreachable. */
export async function getHealth(base: string): Promise<Health> {
  const { status, json } = await call(base, '/health', { timeoutMs: 3000 })
  if (status === 200) return 'ok'
  if (status === 503) return 'loading'
  throw httpError(json, status)
}

export async function getInfo(base: string): Promise<ServerInfo> {
  const { status, json } = await call(base, '/v1/models', { timeoutMs: 5000 })
  if (status !== 200) throw httpError(json, status)
  return parseModels(json)
}

export interface ServerProps {
  /** Start-of-text token as text, e.g. "<|endoftext|>" (Qwen), used for an empty context. */
  bosToken: string | null
}

export function parseProps(json: unknown): ServerProps {
  const bos = isObj(json) ? (json.bos_token ?? json.eos_token) : undefined
  return { bosToken: typeof bos === 'string' && bos !== '' ? bos : null }
}

export async function getProps(base: string): Promise<ServerProps> {
  const { status, json } = await call(base, '/props', { timeoutMs: 5000 })
  if (status !== 200) throw httpError(json, status)
  return parseProps(json)
}

const jsonPost = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

/**
 * The N most likely next tokens after `prompt`, as raw (T = 1) probabilities.
 * `prompt` is text, or token ids (used when the text is too long for the context).
 * Verified on build b12977: the list doesn't change with `temperature`.
 */
export async function getTopN(
  base: string,
  prompt: string | number[],
  n: number,
): Promise<TopToken[]> {
  const { status, json } = await call(base, '/completion', {
    ...jsonPost({
      prompt,
      n_predict: 1,
      n_probs: n,
      // Raw model probabilities: no sampler chain applied to the returned list.
      post_sampling_probs: false,
      temperature: 1,
      cache_prompt: true,
    }),
    timeoutMs: 30_000,
  })
  if (status !== 200) throw httpError(json, status)
  return parseCompletionTopN(json)
}

export async function tokenize(base: string, content: string): Promise<TokenPiece[]> {
  const { status, json } = await call(base, '/tokenize', {
    ...jsonPost({ content, with_pieces: true, add_special: false }),
    timeoutMs: 10_000,
  })
  if (status !== 200) throw httpError(json, status)
  return parseTokenize(json)
}
