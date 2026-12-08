import { useState } from 'react'

type Os = 'mac' | 'windows' | 'linux'

const OS_LABEL: Record<Os, string> = { mac: 'macOS', windows: 'Windows', linux: 'Linux' }

const INSTALL: Record<Os, { cmd: string; note: string }> = {
  mac: { cmd: 'brew install llama.cpp', note: 'In Terminal, with Homebrew (brew.sh) installed.' },
  windows: {
    cmd: 'winget install llama.cpp',
    note: 'In PowerShell or Windows Terminal. Afterwards, close and reopen the terminal so it finds the new command.',
  },
  linux: {
    cmd: 'brew install llama.cpp',
    note: 'With Homebrew for Linux, or download a ready-made build from github.com/ggml-org/llama.cpp/releases.',
  },
}

const serve = (size: '3B' | '7B', port: number) =>
  `llama-server -hf mradermacher/Qwen2.5-${size}-GGUF:Q4_K_M --port ${port} -c 2048`

/** Gemma 3 4B base. --no-mmproj skips the image-reading add-on, which this page doesn't use. */
const serveGemma = (port: number) =>
  `llama-server -hf mradermacher/gemma-3-4b-pt-GGUF:Q4_K_M --no-mmproj --port ${port} -c 2048`

function guessOs(): Os {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
  if (/Windows/i.test(ua)) return 'windows'
  if (/Linux/i.test(ua) && !/Android/i.test(ua)) return 'linux'
  return 'mac'
}

function Command({ cmd }: { cmd: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(cmd)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard blocked: the command is still selectable.
    }
  }
  return (
    <div className="command">
      <code className="mono">{cmd}</code>
      <button type="button" className="copy-button small" onClick={copy}>
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  )
}

/** `port` follows the Server address field, so the commands and the address always agree. */
export function SetupGuide({ port }: { port: number }) {
  const [os, setOs] = useState<Os>(guessOs)
  const address = `http://localhost:${port}`
  const bigPort = port + 1
  const gemmaPort = port + 2
  return (
    <div className="setup-guide">
      <div className="tabs" role="tablist" aria-label="Operating system">
        {(Object.keys(OS_LABEL) as Os[]).map((o) => (
          <button
            key={o}
            type="button"
            role="tab"
            id={`os-tab-${o}`}
            aria-selected={os === o}
            aria-controls="os-panel"
            className={`tab${os === o ? ' is-active' : ''}`}
            onClick={() => setOs(o)}
          >
            {OS_LABEL[o]}
          </button>
        ))}
      </div>

      <ol className="steps" id="os-panel" role="tabpanel" aria-labelledby={`os-tab-${os}`}>
        <li>
          <strong>Install llama.cpp</strong>, a free program that runs AI models on your own
          computer.
          <Command cmd={INSTALL[os].cmd} />
          <p className="muted small">{INSTALL[os].note}</p>
        </li>
        <li>
          <strong>Start a model.</strong> This downloads Qwen2.5-3B (about 2 GB, once) and serves
          it on your computer only.
          <Command cmd={serve('3B', port)} />
          <p className="muted small">
            The number after <span className="mono">--port</span> is the address you connect to:{' '}
            <span className="mono">--port {port}</span> → <span className="mono">{address}</span>.
            Change the address above and this command follows. Leave the window open; when it says
            the server is listening, it's ready.
          </p>
        </li>
        <li>
          <strong>Click Connect above</strong> with <span className="mono">{address}</span> in
          the address field. Chrome and Edge ask to allow access to devices on
          your local network: choose <em>Allow</em>. That's how this page reaches the model on your
          own computer.
        </li>
      </ol>

      <details className="setup-more">
        <summary>A bigger model, other models, and troubleshooting</summary>
        <ul>
          <li>
            <strong>Bigger model (7B, about 4.7 GB):</strong> needs about 16 GB of memory. Start it
            in a second window on its own port, then connect{' '}
            <span className="mono">http://localhost:{bigPort}</span>.
            <Command cmd={serve('7B', bigPort)} />
          </li>
          <li>
            <strong>A model from another company (Gemma 3 4B by Google, about 2.5 GB):</strong>{' '}
            fits in 8 GB of memory, like the 3B. Its tokenizer is different from Qwen's and
            GPT-2's, so the same text splits into different pieces. Start it in another window,
            then connect <span className="mono">http://localhost:{gemmaPort}</span>.
            <Command cmd={serveGemma(gemmaPort)} />
          </li>
          <li>
            <strong>Other models:</strong> any GGUF model llama.cpp supports works, up to whatever
            your computer can hold. Prefer <em>base</em> models over chat ("instruct") models:
            chat tuning skews the raw next-token odds.
          </li>
          <li>
            <strong>Privacy:</strong> the server only listens on your own computer, so your text
            never leaves it. Don't add <span className="mono">--host 0.0.0.0</span>, which would
            open it to your network.
          </li>
          <li>
            <strong>Safari</strong> may block this page from reaching your computer. Use Chrome,
            Edge or Firefox, or{' '}
            <a href="https://github.com/Ali-Aryo/llm-next-token#run-a-local-model">
              run this app locally
            </a>
            .
          </li>
          <li>
            Tested on macOS. The Windows and Linux steps follow llama.cpp's official install
            guide.
          </li>
        </ul>
      </details>
    </div>
  )
}
