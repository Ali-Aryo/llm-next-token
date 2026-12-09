import type { TokenPiece } from '../model/types.ts'

interface Props {
  tokens: TokenPiece[]
  text: string
  stale: boolean
  /** Model name for the heading and tooltips. */
  model: string
  /** Compact: rendered inside a model column instead of as its own card. */
  compact?: boolean
}

export function TokenChips({ tokens, stale, model }: Pick<Props, 'tokens' | 'stale' | 'model'>) {
  return (
    <ol className={`strip${stale ? ' is-stale' : ''}`} aria-label={`${model} tokens`}>
      {tokens.map((t, i) => (
        <li
          key={i}
          className={`chip mono c${i % 6}${t.isByte ? ' is-byte' : ''}`}
          title={
            t.isByte
              ? `${model} token #${t.id}: a byte fragment of a multi-byte character`
              : `${model} token #${t.id}`
          }
        >
          {t.display}
        </li>
      ))}
    </ol>
  )
}

const plural = (n: number) => `${n} ${n === 1 ? 'token' : 'tokens'}`

export function TokenStrip({ tokens, text, stale, model, compact = false }: Props) {
  if (compact) {
    return (
      <div className="strip-compact">
        <p className="strip-compact-head small">
          <span>How {model} splits your text</span>
          <span className="muted">{plural(tokens.length)}</span>
        </p>
        {tokens.length === 0 ? (
          <p className="muted small">Type something to see it split into tokens.</p>
        ) : (
          <TokenChips tokens={tokens} stale={stale} model={model} />
        )}
      </div>
    )
  }
  return (
    <section className="pane-section strip-card" aria-labelledby="strip-title">
      <div className="card-head">
        <h2 id="strip-title">How {model} sees your text</h2>
        <span className="muted small">
          {plural(tokens.length)} · {[...text].length} characters
        </span>
      </div>
      {tokens.length === 0 ? (
        <p className="muted">Type something to see it split into tokens.</p>
      ) : (
        <TokenChips tokens={tokens} stale={stale} model={model} />
      )}
      <p className="muted small">
        Hover a chip to see its ID. <span className="mono">␣</span> is a space: in {model} the space
        belongs to the start of the next word.
      </p>
    </section>
  )
}
