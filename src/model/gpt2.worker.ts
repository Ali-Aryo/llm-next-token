/// <reference lib="webworker" />
/**
 * Runs GPT-2 off the main thread. Caches last-position logits per context
 * string, so typing letters inside a word (same context) needs no model run,
 * and slider changes (temperature / top-p) are instant.
 */
import type { ProgressInfo } from '@huggingface/transformers'
import { type Gpt2, encode, lastLogits, loadGpt2 } from './gpt2Runtime.ts'
import { LRU } from './lru.ts'
import { DEFAULT_VARIANT, type Variant } from './variants.ts'
import { predict } from './predict.ts'
import type { LoadProgress, TokenPiece, WorkerRequest, WorkerResponse } from './types.ts'

declare const self: DedicatedWorkerGlobalScope

const post = (msg: WorkerResponse) => self.postMessage(msg)

let gpt2: Gpt2 | null = null
let loading: Promise<Gpt2> | null = null
const cache = new LRU<string, Float32Array>(20) // ~200 KB per entry

// Per-file download progress, summed for one overall bar.
const files = new Map<string, { loaded: number; total: number }>()

function onProgress(info: ProgressInfo) {
  if (info.status !== 'progress') return
  files.set(info.file, { loaded: info.loaded, total: info.total })
  let loaded = 0
  let total = 0
  for (const f of files.values()) {
    loaded += f.loaded
    total += f.total
  }
  const progress: LoadProgress = { loaded, total, file: info.file }
  post({ type: 'progress', progress })
}

function load(variant: Variant = DEFAULT_VARIANT): Promise<Gpt2> {
  loading ??= (async () => {
    const t0 = performance.now()
    // WASM is plenty for GPT-2 small; WebGPU is a post-Stage-1 stretch goal.
    const g = await loadGpt2({ variant, device: 'wasm', progress_callback: onProgress })
    gpt2 = g
    post({ type: 'ready', device: g.device, dtype: g.variant, loadMs: performance.now() - t0 })
    return g
  })()
  return loading
}

function tokenPieces(g: Gpt2, text: string): TokenPiece[] {
  return encode(g.tokenizer, text).map((id) => ({
    id,
    piece: g.vocab.decoded[id],
    display: g.vocab.display[id],
    isByte: g.vocab.isByte[id] === 1,
  }))
}

async function handleTokenize(req: Extract<WorkerRequest, { type: 'tokenize' }>) {
  const g = gpt2 ?? (await load())
  post({ type: 'tokens', reqId: req.reqId, text: req.text, tokens: tokenPieces(g, req.text) })
}

async function handlePredict(req: Extract<WorkerRequest, { type: 'predict' }>) {
  const g = gpt2 ?? (await load())
  const t0 = performance.now()
  let forwards = 0
  let forwardMs = 0

  const getLogits = async (context: string) => {
    const hit = cache.get(context)
    if (hit) return hit
    const f0 = performance.now()
    const logits = await lastLogits(g, context)
    forwardMs += performance.now() - f0
    forwards++
    cache.set(context, logits)
    return logits
  }

  const result = await predict(req.text, req.opts, g.vocab, getLogits)
  const tokens = tokenPieces(g, req.text)

  post({
    type: 'result',
    reqId: req.reqId,
    text: req.text,
    opts: req.opts,
    result,
    tokens,
    timings: { forwards, forwardMs, totalMs: performance.now() - t0 },
  })
}

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data
  const run =
    msg.type === 'load'
      ? load(msg.variant)
      : msg.type === 'tokenize'
        ? handleTokenize(msg)
        : handlePredict(msg)
  run.catch((err: unknown) => {
    post({
      type: 'error',
      reqId: msg.type === 'load' ? undefined : msg.reqId,
      message: err instanceof Error ? err.message : String(err),
    })
    if (msg.type === 'load') loading = null // allow a retry
  })
}
