import { T_MAX, T_MIN } from '../model/math.ts'
import { DEFAULT_SETTINGS, type Settings } from '../settings.ts'

interface Props {
  value: Settings
  onChange(next: Settings): void
  /** Columns that can drive the ghost text (GPT-2 + ready local models). */
  ghostOptions: { value: string; label: string }[]
  /** The effective ghost source (falls back to GPT-2 when the chosen server is gone). */
  ghostValue: string
}

export function Controls({ value, onChange, ghostOptions, ghostValue }: Props) {
  const set = (patch: Partial<Settings>) => onChange({ ...value, ...patch })
  const isDefault =
    value.temperature === DEFAULT_SETTINGS.temperature && value.topP === DEFAULT_SETTINGS.topP

  return (
    <section className="pane-section controls" aria-labelledby="controls-title">
      <div className="card-head">
        <h2 id="controls-title">Prediction controls</h2>
        {!isDefault && (
          <button
            type="button"
            className="link-button small"
            onClick={() => set({ temperature: DEFAULT_SETTINGS.temperature, topP: DEFAULT_SETTINGS.topP })}
          >
            Reset
          </button>
        )}
      </div>

      <div className="slider">
        <label htmlFor="temperature">
          Temperature <output htmlFor="temperature">{value.temperature.toFixed(2)}</output>
        </label>
        <input
          id="temperature"
          type="range"
          min={T_MIN}
          max={T_MAX}
          step={0.05}
          value={value.temperature}
          onChange={(e) => set({ temperature: Number(e.target.value) })}
          aria-describedby="temperature-hint"
        />
        <p id="temperature-hint" className="muted small">
          Lower: the favourite wins by more. Higher: the odds even out.
        </p>
      </div>

      <div className="slider is-topp">
        <label htmlFor="topp">
          Top-p cut-off <output htmlFor="topp">{value.topP.toFixed(2)}</output>
        </label>
        <input
          id="topp"
          type="range"
          min={0.1}
          max={1}
          step={0.05}
          value={value.topP}
          onChange={(e) => set({ topP: Number(e.target.value) })}
          aria-describedby="topp-hint"
        />
        <p id="topp-hint" className="muted small">
          The dashed line: the smallest group of top tokens that adds up to this share.
        </p>
      </div>

      <label className="switch">
        <input
          type="checkbox"
          checked={value.ghost}
          onChange={(e) => set({ ghost: e.target.checked })}
        />
        <span className="switch-label">Show ghost text in the editor</span>
        <span className="switch-track" aria-hidden="true" />
      </label>

      {ghostOptions.length > 1 && (
        // Buttons, not a <select>: a native dropdown popup can open and close at once in
        // some browsers (seen with embedded ones), and with 2–4 models every option fits.
        <fieldset className="choice-field" disabled={!value.ghost}>
          <legend>Ghost text from</legend>
          <div className="choice-row">
            {ghostOptions.map((o) => (
              <label key={o.value} className="choice">
                <input
                  type="radio"
                  name="ghost-source"
                  className="visually-hidden"
                  value={o.value}
                  checked={ghostValue === o.value}
                  onChange={() => set({ ghostSource: o.value })}
                />
                <span>{o.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </section>
  )
}
