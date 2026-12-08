/**
 * Friendly column titles for local models: "gemma-3-4b-pt" → "Gemma 3 4B",
 * "Qwen2.5-3B" → "Qwen2.5 3B". Chat-tuned builds get "(chat)" appended, since
 * chat tuning skews the raw next-token odds and the reader should know.
 * Anything unrecognised is returned unchanged.
 */
const FAMILIES: { re: RegExp; name: (m: RegExpExecArray) => string }[] = [
  // gemma-3-4b-pt, gemma-2-9b-it, gemma-3-1b
  { re: /^gemma-?(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?b)(?:-(pt|it))?$/i, name: (m) => `Gemma ${m[1]} ${m[2].toUpperCase()}` },
  // Qwen2.5-3B, qwen2.5-7b-instruct, Qwen3-4B-Base
  { re: /^qwen(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?b)(?:-(base|instruct))?$/i, name: (m) => `Qwen${m[1]} ${m[2].toUpperCase()}` },
  // Llama-3.2-3B, Meta-Llama-3.1-8B-Instruct
  { re: /^(?:meta-)?llama-?(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?b)(?:-(instruct))?$/i, name: (m) => `Llama ${m[1]} ${m[2].toUpperCase()}` },
]

const CHAT_SUFFIX = /^(it|instruct)$/i

export function friendlyModelName(name: string): string {
  for (const f of FAMILIES) {
    const m = f.re.exec(name)
    if (m) return m[3] && CHAT_SUFFIX.test(m[3]) ? `${f.name(m)} (chat)` : f.name(m)
  }
  return name
}
