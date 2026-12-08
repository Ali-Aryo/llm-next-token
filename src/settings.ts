export interface Settings {
  temperature: number
  topP: number
  ghost: boolean
  /** Which column drives the ghost text: GPT-2, or a local server's URL. */
  ghostSource: string
}

export const GPT2_SOURCE = 'gpt2'

export const DEFAULT_SETTINGS: Settings = {
  temperature: 1,
  topP: 0.9,
  ghost: true,
  ghostSource: GPT2_SOURCE,
}

/** Number of candidates shown in the bars. */
export const TOP_K = 20
