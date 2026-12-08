/**
 * Main-thread wrapper around the GPT-2 worker.
 *
 * Request flow = coalescing: at most one request in flight. While it runs,
 * newer requests overwrite a single pending slot; when the reply arrives, only
 * the latest pending request is sent. No fixed debounce, so cache hits (typing
 * inside a word, moving a slider) come back in a few ms, and a slow forward pass
 * never builds a queue of stale work. Replies older than the newest one already
 * applied are dropped (defensive; with one in flight they arrive in order).
 */
import { DEFAULT_VARIANT, isVariant, type Variant } from './variants.ts'
import type { PredictOptions, WorkerRequest, WorkerResponse } from './types.ts'

type Listener = (msg: WorkerResponse) => void

export class Gpt2Client {
  private readonly worker: Worker
  private readonly listeners = new Set<Listener>()
  private nextReqId = 0
  private inFlight: number | null = null
  private pending: { text: string; opts: PredictOptions } | null = null
  private lastApplied = 0
  /** Last ready/progress/error state, replayed to late subscribers. */
  private lastStatus: WorkerResponse | null = null

  constructor(variant: Variant) {
    this.worker = new Worker(new URL('./gpt2.worker.ts', import.meta.url), { type: 'module' })
    this.worker.onmessage = (e: MessageEvent<WorkerResponse>) => this.onMessage(e.data)
    this.worker.onerror = (e) =>
      this.emit({ type: 'error', message: e.message || 'The model worker crashed.' })
    this.send({ type: 'load', variant })
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn)
    if (this.lastStatus) fn(this.lastStatus)
    return () => this.listeners.delete(fn)
  }

  request(text: string, opts: PredictOptions): void {
    this.pending = { text, opts }
    this.pump()
  }

  private pump() {
    if (this.inFlight !== null || !this.pending) return
    const { text, opts } = this.pending
    this.pending = null
    const reqId = ++this.nextReqId
    this.inFlight = reqId
    this.send({ type: 'predict', reqId, text, opts })
  }

  private onMessage(msg: WorkerResponse) {
    const reqId = msg.type === 'result' || msg.type === 'error' ? msg.reqId : undefined
    if (reqId !== undefined) {
      if (reqId === this.inFlight) this.inFlight = null
      if (reqId > this.lastApplied) {
        this.lastApplied = reqId
        this.emit(msg)
      }
      this.pump()
      return
    }
    this.lastStatus = msg
    this.emit(msg)
  }

  private emit(msg: WorkerResponse) {
    if (msg.type === 'error' && msg.reqId === undefined) this.lastStatus = msg
    for (const fn of this.listeners) fn(msg)
  }

  private send(msg: WorkerRequest) {
    this.worker.postMessage(msg)
  }
}

let singleton: Gpt2Client | null = null

/** One worker per page; survives React StrictMode's double-mount in dev. */
export function getGpt2Client(): Gpt2Client {
  // `?weights=q8` etc. overrides the default, for comparing variants.
  const param = new URLSearchParams(location.search).get('weights')
  const variant: Variant = isVariant(param) ? param : DEFAULT_VARIANT
  singleton ??= new Gpt2Client(variant)
  return singleton
}
