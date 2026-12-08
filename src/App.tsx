import { useRef, useState } from 'react'
import { CandidateBars } from './components/CandidateBars.tsx'
import { Controls } from './components/Controls.tsx'
import { Editor, type EditorHandle } from './components/Editor.tsx'
import { Explainer, Limitations, TryChips } from './components/Explainer.tsx'
import { LoadingBar } from './components/LoadingBar.tsx'
import { TokenStrip } from './components/TokenStrip.tsx'
import { useNextToken, type NextTokenState } from './hooks/useNextToken.ts'
import type { DisplayCandidate } from './model/types.ts'
import { DEFAULT_SETTINGS, TOP_K, type Settings } from './settings.ts'

export default function App() {
  const [text, setText] = useState('Once upon a')
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const editor = useRef<EditorHandle>(null)

  const s = useNextToken(text, { temperature: settings.temperature, topP: settings.topP, k: TOP_K })
  const current = s.resultText === text
  const ghost = settings.ghost && current && s.result ? s.result.ghost : ''

  const insert = (next: string) => {
    setText(next)
    // Wait for React to commit the new value before moving the caret.
    requestAnimationFrame(() => editor.current?.focusEnd())
  }

  const onPick = (c: DisplayCandidate) => {
    if (current && s.result) insert(s.result.context + c.token)
  }

  return (
    <>
      <header className="site-header">
        <div className="brand">
          <img src="/favicon.svg" alt="" width={32} height={32} />
          <div>
            <h1>Next-Token Visualizer</h1>
            <p className="tagline">
              Watch a real language model choose its next word, one token at a time.
            </p>
          </div>
        </div>
        <StatusPill state={s} />
      </header>

      <main className="layout">
        <section className="card editor-card" aria-labelledby="editor-title">
          <div className="card-head">
            <h2 id="editor-title">Type anything</h2>
            <button type="button" className="link-button small" onClick={() => insert('')}>
              Clear
            </button>
          </div>
          <Editor ref={editor} value={text} onChange={setText} ghost={ghost} />
          <p id="editor-hint" className="muted small hint">
            <kbd>Tab</kbd> accepts the gray suggestion · <kbd>Esc</kbd> hides it · click a bar to
            add that token
          </p>
          <TryChips onPick={insert} />
        </section>

        <section className="card bars-card" aria-labelledby="bars-title">
          <h2 id="bars-title" className="visually-hidden">
            Most likely next tokens
          </h2>
          {s.status === 'error' ? (
            <ErrorBox message={s.error} />
          ) : s.status === 'loading' && !s.result ? (
            <LoadingBar progress={s.progress} />
          ) : (
            <>
              <CandidateBars result={s.result} topP={settings.topP} onPick={onPick} stale={!current} />
              {s.timings && (
                <p className="muted tiny timing">
                  {s.timings.forwards === 0
                    ? `Updated in ${Math.max(1, Math.round(s.timings.totalMs))} ms (reused a cached prediction)`
                    : `GPT-2 ran ${s.timings.forwards}× in ${Math.round(s.timings.forwardMs)} ms`}
                  {s.device && ` · ${s.device}`}
                </p>
              )}
            </>
          )}
        </section>

        <TokenStrip tokens={s.tokens} text={text} stale={!current} />
        <Controls value={settings} onChange={setSettings} />
      </main>

      <Explainer />
      <Limitations />

      <footer className="site-footer">
        <p>
          Built by Ali Shamsi for IAT 111 at SFU, Fall 2026. GPT-2 by OpenAI, run with{' '}
          <a href="https://huggingface.co/docs/transformers.js">Transformers.js</a>.{' '}
          <a href="https://github.com/Ali-Aryo/llm-next-token">Source on GitHub</a>.
        </p>
      </footer>
    </>
  )
}

function StatusPill({ state }: { state: NextTokenState }) {
  const { status, progress } = state
  const pctLoaded =
    progress && progress.total > 0 ? Math.round((progress.loaded / progress.total) * 100) : 0
  const label =
    status === 'ready'
      ? 'GPT-2 running in your browser'
      : status === 'error'
        ? 'Model failed to load'
        : `Loading GPT-2 · ${pctLoaded}%`
  return (
    <span className={`status-pill is-${status}`}>
      <span className="status-dot" aria-hidden="true" />
      {label}
    </span>
  )
}

function ErrorBox({ message }: { message: string | null }) {
  return (
    <div className="error-box" role="alert">
      <p className="bars-title">Couldn't start GPT-2</p>
      <p className="muted small">{message ?? 'Unknown error.'}</p>
      <p className="muted small">
        Check your connection and try again. The model needs a recent Chrome, Edge, Firefox or
        Safari.
      </p>
      <button type="button" className="button" onClick={() => location.reload()}>
        Reload
      </button>
    </div>
  )
}
