/**
 * Main-thread wrapper around the GPT-2 worker.
 *
 * Request flow = coalescing per lane: at most one request in flight overall,
 * and one pending slot per lane (the editor, each How It Works card). While a
 * request runs, newer requests overwrite their lane's slot; when the reply
 * arrives, the next slot is sent, editor first. No fixed debounce, so cache
 * hits (typing inside a word, moving a slider) come back in a few ms, a slow
 * forward pass never builds a queue of stale work, and a demo card can never
 * replace what the editor asked for. Replies older than the newest one already
 * applied in the same lane are dropped (defensive; with one in flight they
 * arrive in order).
 */
import { LaneQueue } from './lanes.ts'
import { DEFAULT_VARIANT, isVariant, type Variant } from './variants.ts'
import type { PredictOptions, WorkerRequest, WorkerResponse } from './types.ts'

/** The Playground editor's lane; served before any other. */
export const EDITOR_LANE = 'editor'

/** `lane` is null for model-wide messages (progress, ready, load errors). */
type Listener = (msg: WorkerResponse, lane: string | null) => void

type Job = { kind: 'predict'; text: string; opts: PredictOptions } | { kind: 'tokenize'; text: string }

export class Gpt2Client {
  private readonly worker: Worker
  private readonly listeners = new Set<Listener>()
  private readonly queue = new LaneQueue<Job>([EDITOR_LANE])
  private nextReqId = 0
  private inFlight: number | null = null
  private readonly laneOf = new Map<number, string>()
  private readonly lastApplied = new Map<string, number>()
  /** Last ready/progress/error state, replayed to late subscribers. */
  private lastStatus: WorkerResponse | null = null

  constructor(variant: Variant) {
    this.worker = new Worker(new URL('./gpt2.worker.ts', import.meta.url), { type: 'module' })
    this.worker.onmessage = (e: MessageEvent<WorkerResponse>) => this.onMessage(e.data)
    this.worker.onerror = (e) =>
      this.emit({ type: 'error', message: e.message || 'The model worker crashed.' }, null)
    this.send({ type: 'load', variant })
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn)
    if (this.lastStatus) fn(this.lastStatus, null)
    return () => this.listeners.delete(fn)
  }

  request(text: string, opts: PredictOptions, lane = EDITOR_LANE): void {
    this.queue.put(lane, { kind: 'predict', text, opts })
    this.pump()
  }

  tokenize(text: string, lane: string): void {
    this.queue.put(lane, { kind: 'tokenize', text })
    this.pump()
  }

  private pump() {
    if (this.inFlight !== null) return
    const next = this.queue.take()
    if (!next) return
    const reqId = ++this.nextReqId
    this.inFlight = reqId
    this.laneOf.set(reqId, next.lane)
    const job = next.item
    this.send(
      job.kind === 'predict'
        ? { type: 'predict', reqId, text: job.text, opts: job.opts }
        : { type: 'tokenize', reqId, text: job.text },
    )
  }

  private onMessage(msg: WorkerResponse) {
    const reqId =
      msg.type === 'result' || msg.type === 'tokens' || msg.type === 'error' ? msg.reqId : undefined
    if (reqId !== undefined) {
      if (reqId === this.inFlight) this.inFlight = null
      const lane = this.laneOf.get(reqId) ?? EDITOR_LANE
      this.laneOf.delete(reqId)
      if (reqId > (this.lastApplied.get(lane) ?? 0)) {
        this.lastApplied.set(lane, reqId)
        this.emit(msg, lane)
      }
      this.pump()
      return
    }
    this.lastStatus = msg
    this.emit(msg, null)
  }

  private emit(msg: WorkerResponse, lane: string | null) {
    if (msg.type === 'error' && msg.reqId === undefined) this.lastStatus = msg
    for (const fn of this.listeners) fn(msg, lane)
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
