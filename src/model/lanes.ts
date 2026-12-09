/**
 * Pending work for one worker, one slot per "lane" (the editor, each How It
 * Works card). Putting into a lane replaces whatever was waiting there, so a
 * lane never builds a queue of stale requests, and one lane can't overwrite
 * another's. take() serves the priority lanes first, then the others in the
 * order they last received work.
 */
export class LaneQueue<T> {
  private readonly pending = new Map<string, T>()
  private readonly priority: readonly string[]

  constructor(priority: readonly string[] = []) {
    this.priority = priority
  }

  put(lane: string, item: T): void {
    // Re-insert so Map order = order of the latest put.
    this.pending.delete(lane)
    this.pending.set(lane, item)
  }

  take(): { lane: string; item: T } | null {
    for (const lane of [...this.priority, ...this.pending.keys()]) {
      if (this.pending.has(lane)) {
        const item = this.pending.get(lane) as T
        this.pending.delete(lane)
        return { lane, item }
      }
    }
    return null
  }

  get size(): number {
    return this.pending.size
  }
}
