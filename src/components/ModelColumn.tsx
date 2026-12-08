import type { ReactNode } from 'react'
import type { ColumnInfo, DisplayCandidate, PredictResult, TokenPiece } from '../model/types.ts'
import { CandidateBars } from './CandidateBars.tsx'
import { TokenStrip } from './TokenStrip.tsx'

export type ColumnStatus = 'loading' | 'ready' | 'error' | 'idle'

interface Props {
  /** Unique, DOM-safe id (two servers may run the same model). */
  id: string
  info: ColumnInfo
  /** Short detail under the name, e.g. "in your browser · fp16". */
  detail: string
  status: ColumnStatus
  /** Compare mode: own header and token strip. Solo: the Stage 1 bars card. */
  variant: 'solo' | 'compare'
  result: PredictResult | null
  tokens: TokenPiece[]
  text: string
  stale: boolean
  topP: number
  onPick(c: DisplayCandidate): void
  /** Shown instead of the bars while loading / disconnected / failed. */
  placeholder?: ReactNode
  /** Small print under the bars (timing). */
  timing?: string | null
  /** A non-fatal problem with the latest prediction. */
  notice?: string | null
  /** Extra header controls (e.g. Remove). */
  actions?: ReactNode
}

export function ModelColumn(p: Props) {
  const id = `col-${p.id}`
  return (
    <section
      className={`card model-col${p.variant === 'solo' ? ' bars-card' : ''}`}
      aria-labelledby={`${id}-title`}
    >
      {p.variant === 'compare' ? (
        <header className="col-head">
          <div className="col-name">
            <span className={`status-dot is-${p.status}`} aria-hidden="true" />
            <h2 id={`${id}-title`}>{p.info.name}</h2>
          </div>
          <p className="col-detail muted small">{p.detail}</p>
          {p.actions && <div className="col-actions">{p.actions}</div>}
        </header>
      ) : (
        <h2 id={`${id}-title`} className="visually-hidden">
          Most likely next tokens
        </h2>
      )}

      {p.placeholder ?? (
        <>
          <CandidateBars
            result={p.result}
            info={p.info}
            topP={p.topP}
            onPick={p.onPick}
            stale={p.stale}
          />
          {p.notice && (
            <p className="col-notice small" role="status">
              {p.notice}
            </p>
          )}
          {p.timing && <p className="muted tiny timing">{p.timing}</p>}
        </>
      )}

      {p.variant === 'compare' && (
        <TokenStrip tokens={p.tokens} text={p.text} stale={p.stale} model={p.info.name} compact />
      )}
    </section>
  )
}
