import type { TokenPiece } from '../model/types.ts'

interface Props {
  tokens: TokenPiece[]
  text: string
  stale: boolean
}

export function TokenStrip({ tokens, text, stale }: Props) {
  return (
    <section className="card strip-card" aria-labelledby="strip-title">
      <div className="card-head">
        <h2 id="strip-title">How GPT-2 sees your text</h2>
        <span className="muted small">
          {tokens.length} {tokens.length === 1 ? 'token' : 'tokens'} · {[...text].length}{' '}
          characters
        </span>
      </div>
      {tokens.length === 0 ? (
        <p className="muted">Type something to see it split into tokens.</p>
      ) : (
        <ol className={`strip${stale ? ' is-stale' : ''}`} aria-label="Tokens">
          {tokens.map((t, i) => (
            <li
              key={i}
              className={`chip mono c${i % 6}${t.isByte ? ' is-byte' : ''}`}
              title={
                t.isByte
                  ? `Token #${t.id}: a byte fragment of a multi-byte character`
                  : `Token #${t.id}`
              }
            >
              {t.display}
            </li>
          ))}
        </ol>
      )}
      <p className="muted small">
        Hover a chip to see its ID. <span className="mono">␣</span> is a space: in GPT-2 the
        space belongs to the start of the next word.
      </p>
    </section>
  )
}
