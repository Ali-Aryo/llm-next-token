/**
 * "Latest wins" request runner, the same flow the GPT-2 client uses: at most one
 * job in flight; while it runs, newer requests overwrite a single pending slot;
 * when it finishes, only the newest pending request runs. A slow server never
 * builds a queue of stale work, and results are delivered in request order.
 */
export interface CoalescerHandlers<Req, Res> {
  onResult(req: Req, res: Res): void
  onError(req: Req, err: unknown): void
}

export class Coalescer<Req, Res> {
  private readonly run: (req: Req) => Promise<Res>
  private readonly handlers: CoalescerHandlers<Req, Res>
  private busy = false
  private pending: { req: Req } | null = null
  private disposed = false

  constructor(run: (req: Req) => Promise<Res>, handlers: CoalescerHandlers<Req, Res>) {
    this.run = run
    this.handlers = handlers
  }

  request(req: Req): void {
    this.pending = { req }
    void this.pump()
  }

  /** Stop delivering results (e.g. the column was removed). */
  dispose(): void {
    this.disposed = true
    this.pending = null
  }

  private async pump(): Promise<void> {
    if (this.busy || !this.pending || this.disposed) return
    const { req } = this.pending
    this.pending = null
    this.busy = true
    try {
      const res = await this.run(req)
      if (!this.disposed) this.handlers.onResult(req, res)
    } catch (err) {
      if (!this.disposed) this.handlers.onError(req, err)
    } finally {
      this.busy = false
    }
    void this.pump()
  }
}
