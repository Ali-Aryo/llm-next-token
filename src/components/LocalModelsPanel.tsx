import { useState, type FormEvent } from 'react'
import { DEFAULT_ENDPOINT_URL, normalizeEndpointUrl } from '../model/endpoints.ts'
import { displayName, type LocalModelState, type LocalStatus } from '../model/localModels.ts'
import { SetupGuide } from './SetupGuide.tsx'

const STATUS_TEXT: Record<LocalStatus, string> = {
  idle: 'Not connected',
  connecting: 'Connecting…',
  loading: 'Loading the model…',
  ready: 'Connected',
  down: "Can't reach it",
}

/** The explicit port in what the user typed ("localhost:8081" → 8081), or null. */
function portOf(input: string): number | null {
  const url = normalizeEndpointUrl(input)
  const port = url ? new URL(url).port : ''
  return port ? Number(port) : null
}

interface PanelProps {
  models: LocalModelState[]
  onAdd(input: string): string | null
  onRemove(url: string): void
  onConnect(url: string): void
}

/** Connect / list local llama-server endpoints, with the setup guide. */
export function LocalModelsPanel({ models, onAdd, onRemove, onConnect }: PanelProps) {
  // Suggest the first free port from 8080 up (the setup guide uses 8080, then 8081).
  const taken = new Set(models.map((m) => m.url))
  let free = 8080
  while (taken.has(`http://localhost:${free}`)) free++
  const suggested = free === 8080 ? DEFAULT_ENDPOINT_URL : `http://localhost:${free}`

  // null = the user hasn't typed, so follow the suggestion.
  const [draft, setDraft] = useState<string | null>(null)
  const input = draft ?? suggested
  const [error, setError] = useState<string | null>(null)
  // The setup guide's commands follow this port, so the two always match.
  const port = portOf(input)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const err = onAdd(input)
    setError(err)
    if (!err) setDraft(null)
  }

  return (
    <section className="card local-panel" aria-labelledby="local-title">
      <div className="card-head">
        <h2 id="local-title">Compare with a model on your laptop</h2>
      </div>
      <p className="muted small intro">
        GPT-2 is tiny. Run a bigger open model (up to about 7 billion parameters) on your own
        computer with llama.cpp and watch both predict side by side. Your text only goes to your own
        machine.
      </p>

      {models.length > 0 && (
        <ul className="endpoint-list">
          {models.map((m) => (
            <li key={m.url} className="endpoint">
              <span className={`status-dot is-${m.status}`} aria-hidden="true" />
              <span className="endpoint-name">
                <strong>{displayName(m)}</strong>
                <span className="muted tiny mono">{m.url}</span>
              </span>
              <span className="muted small endpoint-status">{STATUS_TEXT[m.status]}</span>
              <span className="endpoint-actions">
                {(m.status === 'idle' || m.status === 'down') && (
                  <button type="button" className="link-button small" onClick={() => onConnect(m.url)}>
                    {m.status === 'idle' ? 'Connect' : 'Retry'}
                  </button>
                )}
                <button
                  type="button"
                  className="link-button small"
                  onClick={() => onRemove(m.url)}
                  aria-label={`Remove ${displayName(m)} (${m.url})`}
                >
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      <form className="endpoint-form" onSubmit={submit} noValidate>
        <label htmlFor="endpoint-url" className="small">
          Server address
        </label>
        <p id="endpoint-hint" className="muted tiny field-hint">
          The port must match the number after <span className="mono">--port</span> in your
          llama-server command
          {port !== null && (
            <>
              : <span className="mono">--port {port}</span>
            </>
          )}
          .
        </p>
        <div className="endpoint-row">
          <input
            id="endpoint-url"
            className="text-input mono"
            value={input}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={DEFAULT_ENDPOINT_URL}
            spellCheck={false}
            autoComplete="off"
            aria-invalid={error !== null}
            aria-describedby={error ? 'endpoint-hint endpoint-error' : 'endpoint-hint'}
          />
          <button type="submit" className="button">
            Connect
          </button>
        </div>
        {error && (
          <p id="endpoint-error" className="field-error small" role="alert">
            {error}
          </p>
        )}
      </form>

      <details className="setup">
        <summary>How do I start one? (about 5 minutes)</summary>
        <SetupGuide port={port ?? 8080} />
      </details>
    </section>
  )
}

/** What a local column shows instead of bars when it has nothing to show yet. */
export function LocalPlaceholder({
  model,
  onConnect,
}: {
  model: LocalModelState
  onConnect(url: string): void
}) {
  switch (model.status) {
    case 'idle':
      return (
        <div className="col-placeholder">
          <p>Not connected yet.</p>
          <button type="button" className="button" onClick={() => onConnect(model.url)}>
            Connect
          </button>
        </div>
      )
    case 'connecting':
      return (
        <div className="col-placeholder">
          <p className="muted">Connecting to {model.url}…</p>
        </div>
      )
    case 'loading':
      return (
        <div className="col-placeholder">
          <p className="muted">
            The server is loading the model. This takes a few seconds, or longer on the first run
            while it downloads.
          </p>
        </div>
      )
    case 'down':
      return (
        <div className="col-placeholder" role="alert">
          <p>
            <strong>{model.error ?? `Can't reach ${model.url}.`}</strong>
          </p>
          <ul className="checklist muted small">
            <li>Is llama-server still running in a terminal window?</li>
            <li>
              Does the port match? The address should end in the number after{' '}
              <span className="mono">--port</span>.
            </li>
            <li>
              Chrome / Edge: did you allow access to your local network? (Click the icon left of the
              address bar to change it.)
            </li>
            <li>Safari can block this. Try Chrome, Edge or Firefox.</li>
          </ul>
          <p className="muted tiny">Checking again every 10 seconds.</p>
          <button type="button" className="button" onClick={() => onConnect(model.url)}>
            Try again
          </button>
        </div>
      )
    case 'ready':
      return (
        <div className="col-placeholder">
          <p className="muted">Waiting for the first prediction…</p>
        </div>
      )
  }
}
