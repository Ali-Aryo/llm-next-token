/**
 * GPT-2 uses byte-level BPE: every token is a sequence of raw bytes, stored in
 * the vocab file with each byte mapped to a printable Unicode char (" " → "Ġ").
 * Some tokens are fragments of a multi-byte UTF-8 character (e.g. the first two
 * bytes of "—"), which decode to "�" on their own. This module turns tokens into
 * honest, readable labels.
 */

/** byte → printable char, exactly as GPT-2's `bytes_to_unicode()`. */
function buildByteEncoder(): string[] {
  const bs: number[] = []
  for (let b = 0x21; b <= 0x7e; b++) bs.push(b) // ! .. ~
  for (let b = 0xa1; b <= 0xac; b++) bs.push(b) // ¡ .. ¬
  for (let b = 0xae; b <= 0xff; b++) bs.push(b) // ® .. ÿ
  const cs = [...bs]
  let n = 0
  for (let b = 0; b < 256; b++) {
    if (!bs.includes(b)) {
      bs.push(b)
      cs.push(256 + n)
      n++
    }
  }
  const enc: string[] = new Array(256)
  bs.forEach((b, i) => (enc[b] = String.fromCodePoint(cs[i])))
  return enc
}

const BYTE_ENCODER = buildByteEncoder()
const BYTE_DECODER = new Map(BYTE_ENCODER.map((ch, b) => [ch, b]))

/** Raw vocab piece ("Ġm", "âĢ") → bytes, or null for special tokens like <|endoftext|>. */
export function rawPieceToBytes(raw: string): number[] | null {
  const out: number[] = []
  for (const ch of raw) {
    const b = BYTE_DECODER.get(ch)
    if (b === undefined) return null
    out.push(b)
  }
  return out
}

const hex = (b: number) => b.toString(16).toUpperCase().padStart(2, '0')

export interface TokenLabel {
  /** What to show: spaces as ␣, newlines as ↵, byte fragments as ⟨E2 80⟩. */
  display: string
  /** True when the token is an incomplete UTF-8 sequence. */
  isByte: boolean
}

/** Characters that render as nothing (or as a plain space) and would leave a blank label. */
const INVISIBLE_RE = /[\u1680\u2000-\u200f\u2028\u2029\u202f\u205f\u2060\u3000\ufeff]/g

/** Make whitespace visible so " mom" and "mom" don't look identical. */
export function visibleWhitespace(s: string): string {
  return s
    .replace(/\r\n/g, '\n')
    .replace(/ /g, '␣')
    .replace(/\n/g, '↵')
    .replace(/\t/g, '⇥')
    .replace(/\r/g, '␍')
    .replace(/\u00a0/g, '⍽') // non-breaking space
    .replace(INVISIBLE_RE, (c) => `⟨U+${c.codePointAt(0)?.toString(16).toUpperCase().padStart(4, '0')}⟩`)
}

export function labelToken(decoded: string, raw: string): TokenLabel {
  if (decoded.includes('�')) {
    const bytes = rawPieceToBytes(raw)
    if (bytes) {
      // Keep a leading space visible, then show the remaining bytes as hex.
      const lead = bytes[0] === 0x20 ? '␣' : ''
      const rest = lead ? bytes.slice(1) : bytes
      return { display: `${lead}⟨${rest.map(hex).join(' ')}⟩`, isByte: true }
    }
  }
  if (decoded === '') return { display: raw, isByte: false }
  return { display: visibleWhitespace(decoded), isByte: false }
}

/**
 * Label a token given as raw bytes (llama-server's `bytes` / byte-array pieces).
 * Valid UTF-8 → readable text; an incomplete character → ⟨hex⟩, keeping a
 * leading space visible, the same way GPT-2's byte fragments are shown.
 */
export function labelFromBytes(bytes: readonly number[]): TokenLabel & { text: string } {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bytes))
    return { text, display: text === '' ? '∅' : visibleWhitespace(text), isByte: false }
  } catch {
    const lead = bytes[0] === 0x20 ? '␣' : ''
    const rest = lead ? bytes.slice(1) : bytes
    // Lossy text keeps '�', so it never matches what the user typed.
    const text = new TextDecoder('utf-8').decode(Uint8Array.from(bytes))
    return { text, display: `${lead}⟨${rest.map(hex).join(' ')}⟩`, isByte: true }
  }
}

/** Per-id lookup tables, built once in the worker after the tokenizer loads. */
export interface Vocab {
  /** tokenizer.decode([id]) — keeps the leading space. Used for filtering. */
  decoded: string[]
  display: string[]
  isByte: Uint8Array
}

export function buildVocab(decoded: string[], raw: string[]): Vocab {
  const display: string[] = new Array(decoded.length)
  const isByte = new Uint8Array(decoded.length)
  for (let id = 0; id < decoded.length; id++) {
    const l = labelToken(decoded[id], raw[id] ?? '')
    display[id] = l.display
    isByte[id] = l.isByte ? 1 : 0
  }
  return { decoded, display, isByte }
}
