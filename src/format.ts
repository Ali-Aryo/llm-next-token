/** Percent label: "17.9%", "100%", "<0.1%". */
export const pct = (p: number) =>
  p >= 0.995 ? `${(p * 100).toFixed(0)}%` : p >= 0.001 ? `${(p * 100).toFixed(1)}%` : '<0.1%'

/** "50,257" */
export const count = (n: number) => n.toLocaleString('en-US')
