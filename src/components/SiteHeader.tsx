import { useRef, type KeyboardEvent } from 'react'
import type { NextTokenState } from '../hooks/useNextToken.ts'
import { panelId, tabId, type PageTab } from '../hooks/usePageTab.ts'
import { useTheme, type ThemePref } from '../hooks/useTheme.ts'
import { Icon } from './Icon.tsx'

const TABS: { id: PageTab; label: string }[] = [
  { id: 'playground', label: 'Playground' },
  { id: 'learn', label: 'How It Works' },
]

interface Props {
  tab: PageTab
  onTab(tab: PageTab): void
  gpt2: NextTokenState
  /** Local models connected and answering. */
  localReady: number
  onOpenLocal(): void
}

export function SiteHeader({ tab, onTab, gpt2, localReady, onOpenLocal }: Props) {
  const tabRefs = useRef<Partial<Record<PageTab, HTMLButtonElement | null>>>({})

  // ARIA tabs pattern: arrows / Home / End move between tabs and select them.
  const onKeyDown = (e: KeyboardEvent) => {
    const i = TABS.findIndex((t) => t.id === tab)
    const to =
      e.key === 'ArrowRight' ? (i + 1) % TABS.length
      : e.key === 'ArrowLeft' ? (i - 1 + TABS.length) % TABS.length
      : e.key === 'Home' ? 0
      : e.key === 'End' ? TABS.length - 1
      : null
    if (to === null) return
    e.preventDefault()
    const next = TABS[to].id
    onTab(next)
    tabRefs.current[next]?.focus()
  }

  return (
    <header className="site-header">
      <div className="site-header-inner">
        <div className="header-left">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <Icon name="bars" />
            </span>
            <div>
              <h1>Next-Token Visualizer</h1>
              <p className="tagline">
                Watch a real language model choose its next word, one token at a time.
              </p>
            </div>
          </div>

          <div className="segmented" role="tablist" aria-label="Sections" onKeyDown={onKeyDown}>
            {TABS.map((t) => (
              <button
                key={t.id}
                ref={(el) => {
                  tabRefs.current[t.id] = el
                }}
                type="button"
                role="tab"
                id={tabId(t.id)}
                aria-selected={tab === t.id}
                aria-controls={panelId(t.id)}
                tabIndex={tab === t.id ? 0 : -1}
                className="segmented-tab"
                onClick={() => onTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="header-right">
          <StatusPill state={gpt2} />
          <ThemeButton />
          <button type="button" className="button-quiet" onClick={onOpenLocal}>
            <Icon name="sliders" />
            Local models
            {localReady > 0 && (
              <span className="count-badge">
                {localReady}
                <span className="visually-hidden"> connected</span>
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  )
}

const NEXT_THEME: Record<ThemePref, ThemePref> = { system: 'light', light: 'dark', dark: 'system' }
const THEME_ICON = { system: 'monitor', light: 'sun', dark: 'moon' } as const
const THEME_LABEL: Record<ThemePref, string> = { system: 'System', light: 'Light', dark: 'Dark' }

/** Cycles System → Light → Dark. */
function ThemeButton() {
  const [pref, setPref] = useTheme()
  const next = NEXT_THEME[pref]
  const label = `Theme: ${THEME_LABEL[pref]}. Switch to ${THEME_LABEL[next]}.`
  return (
    <button
      type="button"
      className="icon-button theme-button"
      onClick={() => setPref(next)}
      aria-label={label}
      title={label}
    >
      <Icon name={THEME_ICON[pref]} />
    </button>
  )
}

function StatusPill({ state }: { state: NextTokenState }) {
  const { status, progress } = state
  const pctLoaded =
    progress && progress.total > 0 ? Math.round((progress.loaded / progress.total) * 100) : 0
  return (
    <span className={`status-pill is-${status}`}>
      <span className="status-dot" aria-hidden="true" />
      {status === 'ready' ? (
        <span>
          GPT-2 running<span className="wide-only"> in your browser</span>
        </span>
      ) : status === 'error' ? (
        'GPT-2 failed to load'
      ) : (
        `Loading GPT-2 · ${pctLoaded}%`
      )}
    </span>
  )
}
