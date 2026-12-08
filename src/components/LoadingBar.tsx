import type { LoadProgress } from '../model/types.ts'

const mb = (b: number) => (b / 1e6).toFixed(0)

export function LoadingBar({ progress }: { progress: LoadProgress | null }) {
  const frac = progress && progress.total > 0 ? progress.loaded / progress.total : 0
  const done = frac >= 0.999
  return (
    <div className="loading" role="status">
      <p className="bars-title">{done ? 'Starting GPT-2…' : 'Downloading GPT-2…'}</p>
      <div
        className="progress"
        role="progressbar"
        aria-label="Model download"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(frac * 100)}
      >
        <div className="progress-fill" style={{ transform: `scaleX(${frac})` }} />
      </div>
      <p className="muted small">
        {progress && progress.total > 0
          ? `${mb(progress.loaded)} of ${mb(progress.total)} MB`
          : 'Connecting…'}
      </p>
      <p className="muted small">
        The model (about 250 MB) downloads once. After that your browser keeps a copy, so the next
        visit starts in seconds. Everything runs on your device: nothing you type is sent anywhere.
      </p>
    </div>
  )
}
