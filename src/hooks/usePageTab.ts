import { useCallback, useEffect, useState } from 'react'

export type PageTab = 'playground' | 'learn'

/** The URL hash for each tab. The Playground is the bare URL. */
const HASH: Record<PageTab, string> = { playground: '', learn: '#how-it-works' }

/** DOM ids linking each tab to its panel. */
export const tabId = (t: PageTab) => `tab-${t}`
export const panelId = (t: PageTab) => `panel-${t}`

const fromHash = (hash: string): PageTab => (hash === HASH.learn ? 'learn' : 'playground')

/**
 * The active top-level tab, kept in the URL hash so "How It Works" can be
 * linked to and Back/Forward switch tabs. Uses pushState rather than setting
 * location.hash, so the browser doesn't scroll to an element with that id.
 */
export function usePageTab(): [PageTab, (tab: PageTab) => void] {
  const [tab, setTab] = useState<PageTab>(() => fromHash(location.hash))

  useEffect(() => {
    const sync = () => setTab(fromHash(location.hash))
    window.addEventListener('popstate', sync)
    window.addEventListener('hashchange', sync)
    return () => {
      window.removeEventListener('popstate', sync)
      window.removeEventListener('hashchange', sync)
    }
  }, [])

  const select = useCallback((next: PageTab) => {
    if (fromHash(location.hash) !== next) {
      history.pushState(null, '', `${location.pathname}${location.search}${HASH[next]}`)
    }
    setTab(next)
    window.scrollTo({ top: 0 })
  }, [])

  return [tab, select]
}
