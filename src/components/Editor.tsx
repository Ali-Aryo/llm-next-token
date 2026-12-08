import { forwardRef, useImperativeHandle, useRef, useState, type KeyboardEvent } from 'react'

export interface EditorHandle {
  focusEnd(): void
}

interface Props {
  value: string
  onChange(text: string): void
  /** Ghost text to show after the caret ('' = none). Raw token text, may contain spaces/newlines. */
  ghost: string
}

/** Newlines in a ghost are invisible, so show them as a symbol. */
const visibleGhost = (g: string) => g.replace(/\n/g, '↵')

/**
 * A transparent <textarea> on top of a "mirror" div with identical typography.
 * The mirror renders the same text (invisible) followed by the ghost in gray,
 * so the ghost appears exactly where the caret is. The mirror is in normal flow
 * and sets the height, so the box grows with the text and never scrolls
 * internally: no scroll syncing needed.
 */
export const Editor = forwardRef<EditorHandle, Props>(function Editor(
  { value, onChange, ghost },
  ref,
) {
  const ta = useRef<HTMLTextAreaElement>(null)
  const [caretAtEnd, setCaretAtEnd] = useState(true)
  const [dismissedFor, setDismissedFor] = useState<string | null>(null)

  // No ghost on an empty editor: it would draw on top of the placeholder.
  const showGhost = value !== '' && ghost !== '' && caretAtEnd && dismissedFor !== value

  useImperativeHandle(ref, () => ({
    focusEnd() {
      const el = ta.current
      if (!el) return
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
      setCaretAtEnd(true)
    },
  }))

  const syncCaret = () => {
    const el = ta.current
    if (el) setCaretAtEnd(el.selectionStart === el.value.length && el.selectionEnd === el.value.length)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab' && !e.shiftKey && showGhost) {
      // Only capture Tab when there is something to accept, so keyboard users
      // can still Tab out of the field.
      e.preventDefault()
      onChange(value + ghost)
    } else if (e.key === 'Escape' && showGhost) {
      e.preventDefault()
      setDismissedFor(value)
    }
  }

  return (
    <div className="editor">
      <div className="editor-mirror" aria-hidden="true">
        <span className="editor-mirror-text">{value}</span>
        {showGhost && <span className="ghost">{visibleGhost(ghost)}</span>}
        {/* Keeps a trailing newline's empty line from collapsing. */}
        {'​'}
      </div>
      <textarea
        ref={ta}
        className="editor-input"
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
          syncCaret()
        }}
        onKeyDown={onKeyDown}
        onKeyUp={syncCaret}
        onClick={syncCaret}
        onSelect={syncCaret}
        spellCheck={false}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        placeholder="Start typing…"
        aria-label="Text for the model to continue"
        aria-describedby="editor-hint"
      />
    </div>
  )
})
