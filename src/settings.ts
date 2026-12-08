export interface Settings {
  temperature: number
  topP: number
  ghost: boolean
}

export const DEFAULT_SETTINGS: Settings = { temperature: 1, topP: 0.9, ghost: true }

/** Number of candidates shown in the bars. */
export const TOP_K = 20
