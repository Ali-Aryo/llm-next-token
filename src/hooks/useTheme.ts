import { useEffect, useState } from 'react'

export type ThemePref = 'system' | 'light' | 'dark'

/** Keep in sync with the inline script in index.html, which applies it before first paint. */
const STORAGE_KEY = 'ntv.theme'

function readPref(): ThemePref {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    return 'system'
  }
}

/**
 * Theme preference: 'system' follows the OS (prefers-color-scheme); 'light' /
 * 'dark' force it via <html data-theme>. Remembered per browser; if storage
 * is blocked it simply resets to 'system' next visit.
 */
export function useTheme(): [ThemePref, (pref: ThemePref) => void] {
  const [pref, setPref] = useState<ThemePref>(readPref)

  useEffect(() => {
    const root = document.documentElement
    if (pref === 'system') delete root.dataset.theme
    else root.dataset.theme = pref
    try {
      if (pref === 'system') localStorage.removeItem(STORAGE_KEY)
      else localStorage.setItem(STORAGE_KEY, pref)
    } catch {
      // Private mode or blocked storage: the choice lasts for this visit only.
    }
  }, [pref])

  return [pref, setPref]
}
