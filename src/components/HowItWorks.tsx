/**
 * How It Works: five small hands-on demos plus the limitations. Every number
 * comes from the same in-browser GPT-2 as the Playground (each card has its own
 * request lane, so the demos never disturb the editor). The only fixed numbers
 * are the vocabulary sizes, which are facts about each model.
 */
import { useState, type ReactNode } from 'react'
import { count, pct } from '../format.ts'
import { useGpt2Predict, useGpt2Tokens } from '../hooks/useGpt2Demo.ts'
import { T_MAX, T_MIN } from '../model/math.ts'
import type { DisplayCandidate } from '../model/types.ts'
import { DEFAULT_SETTINGS } from '../settings.ts'
import { TokenChips } from './TokenStrip.tsx'

const GPT2_VOCAB = 50257

interface CardProps {
  id: string
  n: string
  kicker: string
  title: string
  intro: ReactNode
  tone?: 'accent' | 'topp'
  size?: 'wide' | 'full'
  children: ReactNode
}

function Card({ id, n, kicker, title, intro, tone = 'accent', size, children }: CardProps) {
  return (
    <article
      className={`card learn-card${size ? ` is-${size}` : ''}`}
      aria-labelledby={`${id}-title`}
    >
      <header>
        <span className={`learn-kicker is-${tone}`}>
          {n} · {kicker}
        </span>
        <h3 id={`${id}-title`}>{title}</h3>
        <p className="muted small">{intro}</p>
      </header>
      {children}
    </article>
  )
}

/**
 * Small bar list. `scale: 'share'` makes bar length the token's share of 100%
 * (the temperature demo, where bars must visibly grow and shrink); 'top' makes
 * it relative to the #1 token, like the Playground.
 */
function MiniBars({
  candidates,
  label,
  scale = 'top',
  topPIndex = -1,
  topP,
  stale = false,
  onPick,
}: {
  candidates: DisplayCandidate[]
  label: string
  scale?: 'share' | 'top'
  topPIndex?: number
  topP?: number
  stale?: boolean
  onPick?(c: DisplayCandidate): void
}) {
  const max = scale === 'share' ? 1 : (candidates[0]?.prob ?? 1)
  return (
    <ol className={`mini-bars${stale ? ' is-stale' : ''}`} aria-label={label}>
      {candidates.map((c, i) => {
        const outside = topPIndex !== -1 && i > topPIndex
        const body = (
          <>
            <span className="mini-token mono">{c.display}</span>
            <span className="mini-track" aria-hidden="true">
              <span className="mini-fill" style={{ transform: `scaleX(${c.prob / max})` }} />
            </span>
            <span className="mini-pct">{pct(c.prob)}</span>
          </>
        )
        return (
          <li
            key={c.id ?? c.token}
            className={`mini-row${outside ? ' is-outside' : ''}${i === topPIndex + 1 && topPIndex !== -1 ? ' after-cut' : ''}`}
            data-cut={i === topPIndex + 1 && topP !== undefined ? `top-p ${topP.toFixed(2)} cut-off` : undefined}
          >
            {onPick && !c.isByte ? (
              <button type="button" className="mini-button" onClick={() => onPick(c)}>
                {body}
              </button>
            ) : (
              <div className="mini-button is-static">{body}</div>
            )}
          </li>
        )
      })}
    </ol>
  )
}

const Waiting = () => <p className="muted small learn-wait">Waiting for GPT-2…</p>

// ---- 01 · Tokens ----------------------------------------------------------

function TokensCard({ active }: { active: boolean }) {
  const [word, setWord] = useState('unbelievable')
  const [space, setSpace] = useState(false)
  const text = (space ? ' ' : '') + word
  const { tokens, text: shownFor } = useGpt2Tokens('learn-tokens', active ? text : null)
  const n = tokens.length
  return (
    <Card
      id="learn-tokens"
      n="01"
      kicker="Tokenization"
      title="Text becomes tokens"
      intro={
        <>
          Models read word pieces, not letters. GPT-2 has 50,257 of them. Common words with a space
          in front often get a single token; rarer spellings are built from pieces, and an emoji
          from raw bytes (shown as ⟨hex⟩).
        </>
      }
    >
      <div className="learn-demo">
        <div className="learn-row">
          <input
            className="text-input mono"
            value={word}
            onChange={(e) => setWord(e.target.value)}
            aria-label="Word to split into tokens"
            spellCheck={false}
            autoComplete="off"
          />
          <label className="check">
            <input type="checkbox" checked={space} onChange={(e) => setSpace(e.target.checked)} />
            space in front
          </label>
        </div>
        <div className="learn-row" role="group" aria-label="Example words">
          {TOKEN_EXAMPLES.map((w) => (
            <button
              key={w}
              type="button"
              className={`step-chip${w === word ? ' is-active' : ''}`}
              aria-pressed={w === word}
              onClick={() => setWord(w)}
            >
              {w}
            </button>
          ))}
        </div>
        {shownFor === null ? (
          <Waiting />
        ) : n === 0 ? (
          <p className="muted small">Type a word to split it.</p>
        ) : (
          <TokenChips tokens={tokens} stale={shownFor !== text} model="GPT-2" />
        )}
        <p className="learn-note mono">
          {n} {n === 1 ? 'token' : 'tokens'}
          {space ? ' · ␣ is the space' : ''}
          {tokens.some((t) => t.isByte) ? ' · dashed = a fragment of one character' : ''}
        </p>
      </div>
    </Card>
  )
}

// ---- 02 · Scoring, one token at a time ---------------------------------------

const TOKEN_EXAMPLES = ['unbelievable', 'tokenization', 'Saskatchewan', '🎉']

const STORY_START = 'Once upon a'

function ScoringCard({ active }: { active: boolean }) {
  const [text, setText] = useState(STORY_START)
  const { result, text: shownFor } = useGpt2Predict('learn-scoring', active ? text : null, {
    temperature: 1,
    topP: 0.9,
    k: 5,
  })
  const current = result !== null && shownFor === text
  const shown = result ? result.candidates.reduce((a, c) => a + c.prob, 0) : 0
  // Clicking adds the token to the text it was predicted from, like the Playground.
  const add = (c: DisplayCandidate) => {
    if (current && result) setText(result.context + c.token)
  }
  const top = result?.candidates[0]
  return (
    <Card
      id="learn-scoring"
      n="02"
      kicker="Scoring"
      title="Every token gets a probability"
      intro={
        <>
          GPT-2 scores all 50,257 tokens and turns the scores into percentages that add up to 100%.
          A chatbot writes by adding one pick to the text and asking again. Try it.
        </>
      }
    >
      <div className="learn-demo">
        <p className="learn-context">
          <span className="muted">After </span>“{result?.context ?? text}”
        </p>
        {result ? (
          <>
            <MiniBars
              candidates={result.candidates}
              label="GPT-2's top 5 next tokens"
              stale={!current}
              onPick={add}
            />
            <p className="learn-note">
              The other {count(GPT2_VOCAB - result.candidates.length)} tokens share the remaining{' '}
              {pct(Math.max(0, 1 - shown))}.
            </p>
          </>
        ) : (
          <Waiting />
        )}
        <div className="learn-row">
          <button
            type="button"
            className="button-quiet is-small"
            disabled={!current || !top || top.isByte || text.length > 400}
            onClick={() => top && add(top)}
          >
            Add <span className="mono">{top?.display ?? '#1'}</span> and ask again
          </button>
          {text !== STORY_START && (
            <button type="button" className="link-button small" onClick={() => setText(STORY_START)}>
              Start over
            </button>
          )}
        </div>
      </div>
    </Card>
  )
}

// ---- 03 · Mid-word ------------------------------------------------------------

const MID_BASE = 'I love my'
const MID_STEPS = [' m', ' mu', ' mus']

function MidWordCard({ active }: { active: boolean }) {
  const [step, setStep] = useState(0)
  const text = MID_BASE + MID_STEPS[step]
  const { result, text: shownFor } = useGpt2Predict('learn-midword', active ? text : null, {
    temperature: 1,
    topP: 0.9,
    k: 5,
  })
  return (
    <Card
      id="learn-midword"
      n="03"
      kicker="Filtering"
      title="Halfway through a word"
      intro={
        <>
          Once you've typed part of a word, only tokens that start with those letters still fit.
          They're rescaled to add up to 100%. Step through the letters:
        </>
      }
    >
      <div className="learn-demo">
        <div className="learn-row" role="group" aria-label="Letters typed so far">
          {MID_STEPS.map((s, i) => (
            <button
              key={s}
              type="button"
              className={`step-chip mono${i === step ? ' is-active' : ''}`}
              aria-pressed={i === step}
              onClick={() => setStep(i)}
            >
              {s.trim()}
            </button>
          ))}
        </div>
        <p className="learn-context">
          “{MID_BASE}
          <strong>{MID_STEPS[step]}</strong>…”
        </p>
        {result ? (
          <>
            <MiniBars
              candidates={result.candidates}
              label={`Tokens that start with "${MID_STEPS[step].trim()}"`}
              stale={shownFor !== text}
            />
            {result.view === 'completing' && (
              <p className="learn-note">
                Before rescaling, these “{result.partial.trim()}…” tokens had only{' '}
                {pct(result.keptMass)} of GPT-2's prediction after “{result.context}”.
              </p>
            )}
          </>
        ) : (
          <Waiting />
        )}
      </div>
    </Card>
  )
}

// ---- 04 · Temperature and top-p -------------------------------------------

function SandboxCard({ active }: { active: boolean }) {
  const [temperature, setTemperature] = useState(DEFAULT_SETTINGS.temperature)
  const [topP, setTopP] = useState(DEFAULT_SETTINGS.topP)
  const { result, text: shownFor } = useGpt2Predict('learn-sandbox', active ? STORY_START : null, {
    temperature,
    topP,
    k: 8,
  })
  const current = result !== null && shownFor === STORY_START
  return (
    <Card
      id="learn-sandbox"
      n="04"
      kicker="Creativity dials"
      tone="topp"
      size="wide"
      title="Temperature and top-p"
      intro={
        <>
          <strong>Temperature</strong> stretches or squashes the scores before they become
          percentages: low makes the favourite dominate (predictable writing), high evens the odds
          (surprising writing). <strong>Top-p</strong> is the other dial chatbots use: they only
          pick from the smallest group of top tokens that adds up to p. Separate from the
          Playground's settings.
        </>
      }
    >
      <div className="learn-demo sandbox">
        <div className="sandbox-controls">
          <div className="slider">
            <label htmlFor="sb-temperature">
              Temperature <output htmlFor="sb-temperature">{temperature.toFixed(2)}</output>
            </label>
            <input
              id="sb-temperature"
              type="range"
              min={T_MIN}
              max={T_MAX}
              step={0.05}
              value={temperature}
              onChange={(e) => setTemperature(Number(e.target.value))}
            />
          </div>
          <div className="slider is-topp">
            <label htmlFor="sb-topp">
              Top-p cut-off <output htmlFor="sb-topp">{topP.toFixed(2)}</output>
            </label>
            <input
              id="sb-topp"
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={topP}
              onChange={(e) => setTopP(Number(e.target.value))}
            />
          </div>
          <p className="muted small">
            Bar length is each token's share of 100%. At high temperature no bar stands out: the
            50,257 tokens are closer to evenly likely.
          </p>
        </div>
        <div>
          <p className="learn-context">
            <span className="muted">After </span>“{STORY_START}”
          </p>
          {result ? (
            <>
              <MiniBars
                candidates={result.candidates}
                label="GPT-2's top 8 next tokens at this temperature"
                scale="share"
                topPIndex={result.topPIndex}
                topP={topP}
                stale={!current}
              />
              {result.topPIndex === -1 && (
                <p className="learn-note">
                  These 8 cover less than {topP.toFixed(2)}, so the top-p cut-off is further down
                  the list.
                </p>
              )}
            </>
          ) : (
            <Waiting />
          )}
        </div>
      </div>
    </Card>
  )
}

// ---- 05 · Vocabularies ------------------------------------------------------

/**
 * Vocabulary sizes: GPT-2's from its tokenizer; the others as llama-server
 * reports them for the setup guide's models (build log, artefacts A5 / A10).
 */
const VOCABS = [
  { name: 'GPT-2', where: 'in your browser', size: GPT2_VOCAB },
  { name: 'Qwen2.5 3B', where: 'local, optional', size: 151936 },
  { name: 'Gemma 3 4B', where: 'local, optional', size: 262144 },
]

function VocabCard() {
  const max = Math.max(...VOCABS.map((v) => v.size))
  return (
    <Card
      id="learn-vocab"
      n="05"
      kicker="Vocabularies"
      title="Different models, different tokens"
      intro={
        <>
          Every model has its own list of tokens, so the same text splits differently: Qwen2.5
          splits “unbelievable” as un·belie·vable, GPT-2 as un·bel·iev·able. The method is the same.
        </>
      }
    >
      <div className="learn-demo">
        <ul className="vocab-list">
          {VOCABS.map((v, i) => (
            <li key={v.name}>
              <div className="vocab-head">
                <span>
                  {v.name} <span className="muted">· {v.where}</span>
                </span>
                <span className="mono">{count(v.size)}</span>
              </div>
              <span className="mini-track" aria-hidden="true">
                <span
                  className={`mini-fill${i === 0 ? '' : ' is-alt'}`}
                  style={{ transform: `scaleX(${v.size / max})` }}
                />
              </span>
            </li>
          ))}
        </ul>
        <p className="learn-note">
          Local sizes as llama-server reports them, including a few unused slots.
        </p>
      </div>
    </Card>
  )
}

// ---- Limitations --------------------------------------------------------------

function LimitationsCard() {
  return (
    <section className="card learn-card is-full limitations" aria-labelledby="limits-title">
      <header>
        <span className="learn-kicker is-amber">Fine print</span>
        <h3 id="limits-title">Honest limitations</h3>
      </header>
      <ul>
        <li>
          <strong>GPT-2 is small and old.</strong> 124 million parameters, trained in 2019 on web
          pages. Today's chatbots are hundreds of times larger and are tuned to follow
          instructions, so their guesses are far better. The mechanism, picking the next token
          from a probability list, is the same.
        </li>
        <li>
          <strong>Numbers are checked, but not bit-exact.</strong> The model runs in 16-bit
          precision to halve the download. Against the full-precision original in PyTorch, its #1
          token matched on every test prompt and the percentages are within 0.6 points.
        </li>
        <li>
          <strong>Mid-word view finds whole tokens only.</strong> If what you've typed doesn't
          start any single token (unusual words, other languages), the bars show the prediction
          after everything you typed instead, and say so.
        </li>
        <li>
          <strong>Local models report their top 100, not every token.</strong> llama.cpp only
          sends a model's 100 most likely next tokens, so finishing a word searches only those, and
          temperature is estimated from them: exact at 1.00, typically within 2 percentage points
          elsewhere. The local models are also compressed to 4 bits to fit on a laptop, which
          shifts their percentages slightly. GPT-2's column has neither limit.
        </li>
        <li>
          <strong>Memory of about 1,000 tokens.</strong> Beyond that, only the most recent text is
          used. GPT-2 also works best in English.
        </li>
      </ul>
    </section>
  )
}

/** `active`: the tab is open, so the cards may ask GPT-2 for numbers. */
export function HowItWorks({ active }: { active: boolean }) {
  return (
    <div className="learn-grid">
      <TokensCard active={active} />
      <ScoringCard active={active} />
      <MidWordCard active={active} />
      <SandboxCard active={active} />
      <VocabCard />
      <LimitationsCard />
    </div>
  )
}
