import type { DisplayCandidate, PredictResult } from '../model/types.ts'
import { visibleWhitespace } from '../model/bytes.ts'

interface Props {
  result: PredictResult | null
  topP: number
  /** Insert a candidate into the editor. */
  onPick(c: DisplayCandidate): void
  /** True while the shown result is for older text than what's in the editor. */
  stale: boolean
}

export const ROW_H = 34 // px; keep in sync with --row-h in index.css

const pct = (p: number) =>
  p >= 0.995 ? `${(p * 100).toFixed(0)}%` : p >= 0.001 ? `${(p * 100).toFixed(1)}%` : '<0.1%'

/** Last ~40 characters of a context, for the label. */
function tail(s: string, n = 40) {
  const t = s.length > n ? '…' + s.slice(-n).trimStart() : s
  return t.replace(/\n/g, ' ↵ ')
}

export function ContextLabel({ result }: { result: PredictResult }) {
  if (result.view === 'completing') {
    return (
      <>
        <p className="bars-title">
          Finishing the word <q className="mono">{visibleWhitespace(result.partial)}</q>
        </p>
        <p className="bars-sub">
          Only tokens that start with what you've typed, rescaled to add up to 100%. Together they
          had <strong>{pct(result.keptMass)}</strong> of GPT-2's prediction after{' '}
          <q>{tail(result.context) || '(start of text)'}</q>.
        </p>
      </>
    )
  }
  return (
    <>
      <p className="bars-title">
        Next token after <q>{tail(result.context) || '(start of text)'}</q>
      </p>
      <p className="bars-sub">
        {result.fallback ? (
          <>
            No single GPT-2 token starts with{' '}
            <q className="mono">{visibleWhitespace(result.unmatched)}</q>, so instead of finishing
            the word, this shows what comes after everything you typed.
          </>
        ) : (
          "GPT-2's top 20 guesses out of 50,257 possible tokens."
        )}
      </p>
    </>
  )
}

export function CandidateBars({ result, topP, onPick, stale }: Props) {
  if (!result) return null
  const { candidates, topPIndex } = result
  const max = candidates[0]?.prob ?? 1
  const shown = candidates.reduce((a, c) => a + c.prob, 0)

  return (
    <div className={`bars${stale ? ' is-stale' : ''}`}>
      <div className="bars-header" aria-live="polite">
        <ContextLabel result={result} />
      </div>

      <ol className="bars-list" style={{ height: candidates.length * ROW_H }} aria-label="Top 20 next tokens">
        {candidates.map((c, rank) => {
          const inNucleus = topPIndex === -1 || rank <= topPIndex
          const pickable = !c.isByte
          return (
            <li
              key={c.id}
              className={`bar-row${inNucleus ? '' : ' is-outside'}`}
              style={{ transform: `translateY(${rank * ROW_H}px)` }}
            >
              <button
                type="button"
                className="bar-button"
                disabled={!pickable}
                onClick={() => onPick(c)}
                title={
                  c.isByte
                    ? 'A byte fragment: part of a character that takes several bytes (like an emoji or accented letter). GPT-2 works on raw bytes, so some tokens are only pieces of a character.'
                    : `Token #${c.id}${result.view === 'completing' ? ` · ${pct(c.rawProb)} before rescaling` : ''} · click to insert`
                }
                aria-label={`${c.isByte ? 'byte fragment' : JSON.stringify(c.token)}, ${pct(c.prob)}`}
              >
                <span className="bar-rank">{rank + 1}</span>
                <span className={`bar-token mono${c.isByte ? ' is-byte' : ''}`}>{c.display}</span>
                <span className="bar-track">
                  <span className="bar-fill" style={{ transform: `scaleX(${c.prob / max})` }} />
                </span>
                <span className="bar-pct">{pct(c.prob)}</span>
              </button>
            </li>
          )
        })}
        {topPIndex !== -1 && topPIndex < candidates.length - 1 && (
          <li
            className="topp-line"
            aria-hidden="true"
            style={{ transform: `translateY(${(topPIndex + 1) * ROW_H}px)` }}
          >
            <span>top-p {topP.toFixed(2)} cut-off</span>
          </li>
        )}
      </ol>

      <p className="bars-foot">
        {topPIndex === -1
          ? `These 20 cover ${pct(shown)}, so the top-p ${topP.toFixed(2)} cut-off is further down the list.`
          : `Bar length is relative to the top choice. Faded rows fall outside top-p ${topP.toFixed(2)}.`}
      </p>
    </div>
  )
}
