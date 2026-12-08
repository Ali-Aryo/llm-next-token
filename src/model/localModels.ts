/**
 * State for every connected llama-server, outside React so App can read all
 * columns at once (ghost source, click-to-insert) via useSyncExternalStore.
 *
 * Each endpoint has its own client and coalescer, so a slow or dead server
 * never delays GPT-2 or another column. Health is polled every 10 s; a server
 * that comes back is picked up automatically.
 *
 * Chrome asks permission before a public site may call localhost ("Local
 * Network Access"), and recommends asking from a user gesture. So nothing
 * contacts localhost on page load unless permission was already granted (or
 * the browser has no such permission): otherwise saved endpoints wait, idle,
 * for a Connect click.
 */
import { Coalescer } from './coalesce.ts'
import { loadEndpoints, normalizeEndpointUrl, saveEndpoints } from './endpoints.ts'
import { getHealth, getInfo, LlamaError, type ServerInfo } from './llamaApi.ts'
import { friendlyModelName } from './modelNames.ts'
import { LlamaClient, type LocalRequest, type LocalResponse } from './llamaClient.ts'

export type LocalStatus = 'idle' | 'connecting' | 'loading' | 'ready' | 'down'

export interface LocalModelState {
  url: string
  status: LocalStatus
  info: ServerInfo | null
  /** Why the server is down, or why the last prediction failed. */
  error: string | null
  response: LocalResponse | null
}

interface Entry {
  state: LocalModelState
  client: LlamaClient
  coalescer: Coalescer<LocalRequest, LocalResponse>
  timer: ReturnType<typeof setInterval> | null
  checking: boolean
}

const HEALTH_INTERVAL_MS = 10_000

/** Column / list label: the model's friendly name once known, else the address. */
export const displayName = (m: LocalModelState): string =>
  m.info ? friendlyModelName(m.info.name) : m.url.replace(/^https?:\/\//, '')

function describe(err: unknown, url: string): string {
  if (err instanceof LlamaError) {
    if (err.kind === 'network') return `Can't reach ${url}.`
    if (err.kind === 'timeout') return `${url} didn't answer in time.`
    return err.message
  }
  return err instanceof Error ? err.message : String(err)
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage
  } catch {
    return undefined
  }
}

/** True unless the browser would show a local-network permission prompt (or has denied it). */
async function mayContactLocalhostUnprompted(): Promise<boolean> {
  if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) return true
  for (const name of ['loopback-network', 'local-network-access', 'local-network']) {
    try {
      const status = await navigator.permissions.query({ name: name as PermissionName })
      return status.state === 'granted'
    } catch {
      // Unknown permission name in this browser: try the next one.
    }
  }
  return true // No local-network permission in this browser, so no prompt.
}

export class LocalModels {
  private readonly entries = new Map<string, Entry>()
  private snapshot: LocalModelState[] = []
  private readonly listeners = new Set<() => void>()
  private last: LocalRequest | null = null
  private readonly storage = safeStorage()
  private initialised = false

  constructor() {
    for (const { url } of loadEndpoints(this.storage)) this.create(url)
    this.emit()
  }

  // ---- React bindings (stable references) ---------------------------------

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  getSnapshot = (): LocalModelState[] => this.snapshot

  /** Reconnect saved endpoints on page load, when that won't trigger a permission prompt. */
  init = async (): Promise<void> => {
    if (this.initialised || this.entries.size === 0) return
    this.initialised = true
    if (await mayContactLocalhostUnprompted()) {
      for (const url of this.entries.keys()) this.connect(url)
    }
  }

  /** Add (or reconnect) an endpoint from user input. Returns an error message, or null. */
  add = (input: string): string | null => {
    const url = normalizeEndpointUrl(input)
    if (!url) return 'Enter an address like http://localhost:8080'
    if (!this.entries.has(url)) {
      this.create(url)
      this.save()
    }
    this.connect(url)
    return null
  }

  remove = (url: string): void => {
    const e = this.entries.get(url)
    if (!e) return
    if (e.timer) clearInterval(e.timer)
    e.coalescer.dispose()
    this.entries.delete(url)
    this.save()
    this.emit()
  }

  /** Start (or restart) talking to an endpoint. Call from a click for the first contact. */
  connect = (url: string): void => {
    const e = this.entries.get(url)
    if (!e) return
    if (e.state.status === 'idle' || e.state.status === 'down') this.update(e, { status: 'connecting' })
    void this.check(e)
    e.timer ??= setInterval(() => void this.check(e), HEALTH_INTERVAL_MS)
  }

  /** Ask every ready server about the latest text. */
  request = (text: string, opts: LocalRequest['opts']): void => {
    this.last = { text, opts }
    for (const e of this.entries.values()) {
      if (e.state.status === 'ready') e.coalescer.request(this.last)
    }
  }

  // ---- Internals -----------------------------------------------------------

  private create(url: string): void {
    const client = new LlamaClient(url)
    const entry: Entry = {
      state: { url, status: 'idle', info: null, error: null, response: null },
      client,
      timer: null,
      checking: false,
      coalescer: new Coalescer((req) => client.predict(req), {
        onResult: (_, response) => this.update(entry, { response, error: null }),
        onError: (_, err) => {
          this.update(entry, { error: describe(err, url) })
          // Lost the server mid-typing: find out now instead of at the next poll.
          if (err instanceof LlamaError && (err.kind === 'network' || err.kind === 'timeout')) {
            void this.check(entry)
          }
        },
      }),
    }
    this.entries.set(url, entry)
  }

  private async check(e: Entry): Promise<void> {
    if (e.checking || !this.entries.has(e.state.url)) return
    e.checking = true
    const url = e.state.url
    try {
      const health = await getHealth(url)
      if (health === 'loading') {
        this.update(e, { status: 'loading', error: null })
      } else if (e.state.status !== 'ready') {
        // (Re)connected: the server may have restarted with another model.
        const info = await getInfo(url)
        e.client.clear()
        this.update(e, { status: 'ready', info, error: null })
        if (this.last) e.coalescer.request(this.last)
      }
    } catch (err) {
      if (this.entries.has(url)) this.update(e, { status: 'down', error: describe(err, url) })
    } finally {
      e.checking = false
    }
  }

  private update(e: Entry, patch: Partial<LocalModelState>): void {
    if (!this.entries.has(e.state.url)) return
    e.state = { ...e.state, ...patch }
    this.emit()
  }

  private emit(): void {
    this.snapshot = [...this.entries.values()].map((e) => e.state)
    for (const fn of this.listeners) fn()
  }

  private save(): void {
    saveEndpoints(
      this.storage,
      [...this.entries.keys()].map((url) => ({ url })),
    )
  }
}

let singleton: LocalModels | null = null

/** One store per page; survives React StrictMode's double-mount in dev. */
export function getLocalModels(): LocalModels {
  singleton ??= new LocalModels()
  return singleton
}
