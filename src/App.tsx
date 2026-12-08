import { useRef, useState } from 'react'
import { Controls } from './components/Controls.tsx'
import { Editor, type EditorHandle } from './components/Editor.tsx'
import { Explainer, Limitations, TryChips } from './components/Explainer.tsx'
import { LoadingBar } from './components/LoadingBar.tsx'
import { LocalModelsPanel, LocalPlaceholder } from './components/LocalModelsPanel.tsx'
import { ModelColumn, type ColumnStatus } from './components/ModelColumn.tsx'
import { TokenStrip } from './components/TokenStrip.tsx'
import { useLocalModels } from './hooks/useLocalModels.ts'
import { useNextToken, type NextTokenState } from './hooks/useNextToken.ts'
import { displayName, type LocalModelState, type LocalStatus } from './model/localModels.ts'
import type { ColumnInfo, DisplayCandidate, PredictResult } from './model/types.ts'
import { DEFAULT_SETTINGS, GPT2_SOURCE, TOP_K, type Settings } from './settings.ts'

const GPT2_INFO: ColumnInfo = { name: 'GPT-2', where: 'browser', vocabSize: 50257 }

const LOCAL_COLUMN_STATUS: Record<LocalStatus, ColumnStatus> = {
  idle: 'idle',
  connecting: 'loading',
  loading: 'loading',
  ready: 'ready',
  down: 'error',
}

/** "http://localhost:8082" → "port 8082"; other hosts keep their name. */
function endpointLabel(url: string): string {
  const u = new URL(url)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)
  return local ? `port ${u.port || (u.protocol === 'https:' ? 443 : 80)}` : u.host
}

const ms = (t: number) => `${Math.max(1, Math.round(t))} ms`

export default function App() {
  const [text, setText] = useState('Once upon a')
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const editor = useRef<EditorHandle>(null)

  const opts = { temperature: settings.temperature, topP: settings.topP, k: TOP_K }
  const s = useNextToken(text, opts)
  const local = useLocalModels(text, opts)
  const compare = local.models.length > 0

  const gpt2Current = s.resultText === text
  const ready = local.models.filter((m) => m.status === 'ready')
  // A chosen local source that disconnected falls back to GPT-2.
  const ghostModel = ready.find((m) => m.url === settings.ghostSource)
  const ghostValue = ghostModel ? ghostModel.url : GPT2_SOURCE

  let ghost = ''
  if (settings.ghost) {
    if (ghostModel) {
      const r = ghostModel.response
      ghost = r && r.text === text ? r.result.ghost : ''
    } else if (gpt2Current && s.result) {
      ghost = s.result.ghost
    }
  }

  const insert = (next: string) => {
    setText(next)
    // Wait for React to commit the new value before moving the caret.
    requestAnimationFrame(() => editor.current?.focusEnd())
  }

  /** Clicking a bar appends that column's token to the context it was predicted from. */
  const pickFrom = (result: PredictResult | null, current: boolean) => (c: DisplayCandidate) => {
    if (current && result) insert(result.context + c.token)
  }

  const gpt2Column = (
    <ModelColumn
      id="gpt2"
      info={GPT2_INFO}
      detail={`in your browser${s.device ? ` · ${s.device}` : ''}`}
      status={s.status}
      variant={compare ? 'compare' : 'solo'}
      result={s.result}
      tokens={s.tokens}
      text={text}
      stale={!gpt2Current}
      topP={settings.topP}
      onPick={pickFrom(s.result, gpt2Current)}
      placeholder={
        s.status === 'error' ? (
          <ErrorBox message={s.error} />
        ) : s.status === 'loading' && !s.result ? (
          <LoadingBar progress={s.progress} />
        ) : undefined
      }
      timing={gpt2Timing(s, compare)}
    />
  )

  const localColumn = (m: LocalModelState) => {
    const r = m.response
    const current = r?.text === text
    const name = displayName(m)
    return (
      <ModelColumn
        key={m.url}
        id={`local-${m.url.replace(/[^\w]+/g, '-')}`}
        info={{ name, where: 'local', vocabSize: m.info?.vocabSize ?? null }}
        detail={[`on your laptop`, endpointLabel(m.url), m.info?.quant].filter(Boolean).join(' · ')}
        status={LOCAL_COLUMN_STATUS[m.status]}
        variant="compare"
        result={r?.result ?? null}
        tokens={r?.tokens ?? []}
        text={text}
        stale={!current}
        topP={settings.topP}
        onPick={pickFrom(r?.result ?? null, current)}
        placeholder={
          m.status !== 'ready' || !r ? (
            <LocalPlaceholder model={m} onConnect={local.connect} />
          ) : undefined
        }
        notice={m.status === 'ready' ? m.error : null}
        timing={
          r
            ? r.calls === 0
              ? `Updated in ${ms(r.ms)} (reused a cached answer)`
              : `${name} answered in ${ms(r.ms)}`
            : null
        }
        actions={
          <button
            type="button"
            className="link-button small"
            onClick={() => local.remove(m.url)}
            aria-label={`Remove ${name} (${m.url})`}
          >
            Remove
          </button>
        }
      />
    )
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
        <StatusPill state={s} localReady={ready.length} />
      </header>

      <main className={`layout${compare ? ' is-compare' : ''}`}>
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
            {ghostModel && settings.ghost ? ` · suggestion from ${displayName(ghostModel)}` : ''}
          </p>
          <TryChips onPick={insert} />
        </section>

        {compare ? (
          <div className="model-cols">
            {gpt2Column}
            {local.models.map(localColumn)}
          </div>
        ) : (
          <>
            {gpt2Column}
            <TokenStrip tokens={s.tokens} text={text} stale={!gpt2Current} model="GPT-2" />
          </>
        )}

        <Controls
          value={settings}
          onChange={setSettings}
          ghostValue={ghostValue}
          ghostOptions={[
            { value: GPT2_SOURCE, label: 'GPT-2' },
            ...ready.map((m) => ({ value: m.url, label: displayName(m) })),
          ]}
        />
        <LocalModelsPanel
          models={local.models}
          onAdd={local.add}
          onRemove={local.remove}
          onConnect={local.connect}
        />
      </main>

      <Explainer />
      <Limitations />

      <footer className="site-footer">
        <p>
          Built by Ali Shamsi for IAT 111 at SFU, Fall 2026. GPT-2 by OpenAI, run with{' '}
          <a href="https://huggingface.co/docs/transformers.js">Transformers.js</a>. Local models
          via <a href="https://github.com/ggml-org/llama.cpp">llama.cpp</a>.{' '}
          <a href="https://github.com/Ali-Aryo/llm-next-token">Source on GitHub</a>.
        </p>
      </footer>
    </>
  )
}

function gpt2Timing(s: NextTokenState, compare: boolean): string | null {
  if (!s.timings) return null
  const t =
    s.timings.forwards === 0
      ? `Updated in ${ms(s.timings.totalMs)} (reused a cached prediction)`
      : `GPT-2 ran ${s.timings.forwards}× in ${Math.round(s.timings.forwardMs)} ms`
  // In compare mode the device is already in the column header.
  return compare || !s.device ? t : `${t} · ${s.device}`
}

function StatusPill({ state, localReady }: { state: NextTokenState; localReady: number }) {
  const { status, progress } = state
  const pctLoaded =
    progress && progress.total > 0 ? Math.round((progress.loaded / progress.total) * 100) : 0
  const label =
    status === 'ready'
      ? 'GPT-2 running in your browser'
      : status === 'error'
        ? 'Model failed to load'
        : `Loading GPT-2 · ${pctLoaded}%`
  const extra = localReady > 0 ? ` · ${localReady} local model${localReady > 1 ? 's' : ''}` : ''
  return (
    <span className={`status-pill is-${status}`}>
      <span className="status-dot" aria-hidden="true" />
      {label}
      {extra}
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
