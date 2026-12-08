const EXAMPLES = [
  'The capital of France is',
  'Once upon a',
  '1, 2, 3, 4,',
  'My favourite food is',
  'unbelievable',
]

export function TryChips({ current, onPick }: { current: string; onPick(text: string): void }) {
  return (
    <div className="try">
      <span className="muted small">Try:</span>
      {EXAMPLES.map((ex) => (
        <button
          key={ex}
          type="button"
          className={`try-chip${current === ex ? ' is-active' : ''}`}
          onClick={() => onPick(ex)}
        >
          {ex}
        </button>
      ))}
    </div>
  )
}

export function Explainer() {
  return (
    <section className="explainer" aria-labelledby="explainer-title">
      <h2 id="explainer-title">What am I looking at?</h2>
      <div className="explainer-grid">
        <article className="card">
          <h3>1 · Text becomes tokens</h3>
          <p>
            A language model doesn't read letters or words. It reads <strong>tokens</strong>:
            common words, pieces of rarer words, punctuation. GPT-2 knows 50,257 of them. The
            coloured chips show how your text gets split. Try "unbelievable": on its own it becomes
            four pieces, but type a word before it and "␣unbelievable" is a single token.
          </p>
        </article>
        <article className="card">
          <h3>2 · Every token gets a probability</h3>
          <p>
            For each step, GPT-2 gives every one of its 50,257 tokens a score. The scores become
            percentages that add up to 100%. The bars show the top 20; the gray ghost text is the
            #1 pick. That's the whole trick: chatbots write by picking from a list like this{' '}
            <strong>one token at a time</strong>, adding the pick to the text, and asking again.
          </p>
        </article>
        <article className="card">
          <h3>3 · Halfway through a word</h3>
          <p>
            When you've typed part of a word, the bars show only the tokens that start with
            those letters, rescaled to 100%. Watch them reshuffle with every letter: after "I love my m"
            it could be "mom", "music" or "money"; by "mus" it's almost certainly "music". Once the word looks finished, the
            bars switch to what comes next.
          </p>
        </article>
        <article className="card">
          <h3>4 · Temperature and top-p</h3>
          <p>
            <strong>Temperature</strong> stretches or squashes the scores before they become
            percentages. Low temperature makes the favourite dominate (predictable writing); high
            temperature evens the odds (surprising writing). <strong>Top-p</strong> is another
            dial chatbots use: they only pick from the smallest group of top tokens that adds up
            to p. The dashed line shows where that group ends.
          </p>
        </article>
        <article className="card">
          <h3>5 · Different models, different tokens</h3>
          <p>
            Every model has its own vocabulary. Qwen2.5, a newer open model you can run on a laptop,
            knows about 151,000 tokens to GPT-2's 50,257, and splits "unbelievable" as
            un·belie·vable where GPT-2 uses un·bel·iev·able. Connect one under Local models to compare: the
            guesses differ, but the method is identical. One token at a time, from a list of
            probabilities.
          </p>
        </article>
      </div>
    </section>
  )
}

export function Limitations() {
  return (
    <section className="limitations" aria-labelledby="limits-title">
      <h2 id="limits-title">Honest limitations</h2>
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
          elsewhere. The local models are also compressed
          to 4 bits to fit on a laptop, which shifts their percentages slightly. GPT-2's column has
          neither limit.
        </li>
        <li>
          <strong>Memory of about 1,000 tokens.</strong> Beyond that, only the most recent text is
          used. GPT-2 also works best in English.
        </li>
      </ul>
    </section>
  )
}
