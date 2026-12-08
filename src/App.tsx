// Temporary M1 debug UI — replaced in M2.
import { useState } from 'react'
import { useNextToken } from './hooks/useNextToken.ts'

const OPTS = { temperature: 1, topP: 0.9, k: 20 }

export default function App() {
  const [text, setText] = useState('I love my m')
  const s = useNextToken(text, OPTS)
  return (
    <main style={{ fontFamily: 'system-ui', padding: 16 }}>
      <textarea id="debug-input" value={text} onChange={(e) => setText(e.target.value)} rows={3} cols={60} />
      <pre id="debug-out">
        {JSON.stringify(
          {
            status: s.status,
            progress: s.progress,
            error: s.error,
            device: s.device,
            timings: s.timings,
            view: s.result?.view,
            context: s.result?.context,
            partial: s.result?.partial,
            ghost: s.result?.ghost,
            topPIndex: s.result?.topPIndex,
            resultText: s.resultText,
            top: s.result?.candidates.slice(0, 8).map((c) => `${c.display} ${(c.prob * 100).toFixed(2)}%`),
            tokens: s.tokens.map((t) => t.display),
          },
          null,
          2,
        )}
      </pre>
    </main>
  )
}
