const EXAMPLES = [
  'The capital of France is',
  'Once upon a',
  '1, 2, 3, 4,',
  'My favourite food is',
  'unbelievable',
]

/** Example prompts under the editor; the one matching the current text is highlighted. */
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
