/** Local llama-server endpoints the user has connected. Pure apart from the storage helpers. */

export interface LocalEndpoint {
  /** The server's origin, e.g. "http://localhost:8080". Doubles as a stable id. */
  url: string
}

export const DEFAULT_ENDPOINT_URL = 'http://localhost:8080'
const STORAGE_KEY = 'ntv.localEndpoints.v1'

/**
 * Turn what the user typed into a server origin, or null if it isn't usable.
 * Accepts "localhost:8080", "127.0.0.1:8081/" or a full URL; keeps only the origin.
 */
export function normalizeEndpointUrl(input: string): string | null {
  const s = input.trim()
  if (s === '') return null
  const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(s) ? s : `http://${s}`
  let u: URL
  try {
    u = new URL(withScheme)
  } catch {
    return null
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
  if (u.hostname === '' || u.username || u.password) return null
  return u.origin
}

/** Read saved endpoints. Storage can be missing or throw (private mode); that's not an error. */
export function loadEndpoints(storage: Pick<Storage, 'getItem'> | undefined): LocalEndpoint[] {
  try {
    const raw = storage?.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const seen = new Set<string>()
    const out: LocalEndpoint[] = []
    for (const item of parsed) {
      const url =
        typeof item === 'object' && item !== null && 'url' in item && typeof item.url === 'string'
          ? normalizeEndpointUrl(item.url)
          : null
      if (url && !seen.has(url)) {
        seen.add(url)
        out.push({ url })
      }
    }
    return out
  } catch {
    return []
  }
}

export function saveEndpoints(
  storage: Pick<Storage, 'setItem'> | undefined,
  endpoints: readonly LocalEndpoint[],
): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(endpoints))
  } catch {
    // Quota or privacy settings: the list just won't survive a reload.
  }
}
