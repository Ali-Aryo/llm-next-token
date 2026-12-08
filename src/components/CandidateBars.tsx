import type { ColumnInfo, DisplayCandidate, PredictResult } from '../model/types.ts'
import { visibleWhitespace } from '../model/bytes.ts'

interface Props {
  result: PredictResult | null
  info: ColumnInfo
  topP: number
  /** Insert a candidate into the editor. */
  onPick(c: DisplayCandidate): void
  /** True while the shown result is for older text than what's in the editor. */
  stale: boolean
}

export const ROW_H = 34 // px; keep in sync with --row-h in index.css

const pct = (p: number) =>
  p >= 0.995 ? `${(p * 100).toFixed(0)}%` : p >= 0.001 ? `${(p * 100).toFixed(1)}%` : '<0.1%'

const count = (n: number) => n.toLocaleString('en-US')

/** Last ~40 characters of a context, for the label. */
function tail(s: string, n = 40) {
  const t = s.length > n ? '…' + s.slice(-n).trimStart() : s
  return t.replace(/\n/g, ' ↵ ')
}

function ContextLabel({ result, info }: { result: PredictResult; info: ColumnInfo }) {
  const { topN } = result
  if (result.view === 'completing') {
    return (
      <>
        <p className="bars-title">
          Finishing the word <q className="mono">{visibleWhitespace(result.partial)}</q>
        </p>
        <p className="bars-sub">
          {topN
            ? `Only tokens that start with what you've typed, from ${info.name}'s top ${topN.n}, rescaled to add up to 100%. `
            : "Only tokens that start with what you've typed, rescaled to add up to 100%. "}
          Together they had <strong>{pct(result.keptMass)}</strong> of {info.name}'s prediction after{' '}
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
            {topN
              ? `None of ${info.name}'s top ${topN.n} guesses start with `
              : `No single ${info.name} token starts with `}
            <q className="mono">{visibleWhitespace(result.unmatched)}</q>, so instead of finishing the
            word, this shows what comes after everything you typed.
          </>
        ) : (
          `${info.name}'s top 20 guesses${info.vocabSize ? ` out of ${count(info.vocabSize)} possible tokens` : ''}.`
        )}
      </p>
    </>
  )
}

function footnote(result: PredictResult, topP: number, shown: number): string {
  const parts: string[] = []
  if (result.topPIndex === -1) {
    parts.push(
      `These 20 cover ${pct(shown)}, so the top-p ${topP.toFixed(2)} cut-off is further down the list.`,
    )
  } else {
    parts.push(
      `Bar length is relative to the top choice. Faded rows fall outside top-p ${topP.toFixed(2)}.`,
    )
  }
  if (result.topN?.approxTemperature) {
    parts.push(`Temperature is estimated from the top ${result.topN.n} (exact at 1.00).`)
  }
  return parts.join(' ')
}

export function CandidateBars({ result, info, topP, onPick, stale }: Props) {
  if (!result) return null
  const { candidates, topPIndex } = result
  const max = candidates[0]?.prob ?? 1
  const shown = candidates.reduce((a, c) => a + c.prob, 0)

  return (
    <div className={`bars${stale ? ' is-stale' : ''}`}>
      <div className="bars-header" aria-live="polite">
        <ContextLabel result={result} info={info} />
      </div>

      <ol
        className="bars-list"
        style={{ height: candidates.length * ROW_H }}
        aria-label={`${info.name}: top ${candidates.length} next tokens`}
      >
        {candidates.map((c, rank) => {
          const inNucleus = topPIndex === -1 || rank <= topPIndex
          const pickable = !c.isByte
          const idLabel = c.id === null ? '' : `Token #${c.id} · `
          return (
            <li
              key={c.id ?? `t:${c.token}`}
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
                    ? `A byte fragment: part of a character that takes several bytes (like an emoji or accented letter). ${info.name} works on raw bytes, so some tokens are only pieces of a character.`
                    : `${idLabel}${result.view === 'completing' ? `${pct(c.rawProb)} before rescaling · ` : ''}${c.display.includes('⍽') ? '⍽ is a non-breaking space · ' : ''}click to insert`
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

      <p className="bars-foot">{footnote(result, topP, shown)}</p>
    </div>
  )
}
