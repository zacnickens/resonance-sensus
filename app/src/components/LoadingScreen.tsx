import { BookOpen, RefreshCw } from "lucide-react";
import type { LoadProgress } from "../data/snapshot";

type Props = {
  progress: LoadProgress;
  error: string | null;
  onRetry: () => void;
};

export function LoadingScreen({ progress, error, onRetry }: Props) {
  return (
    <div className="loading-screen" role="status" aria-live="polite">
      <div className="loading-card">
        <div className="loading-brand">
          <BookOpen size={22} className="brand-icon" aria-hidden="true" />
          <span>
            Resonance Sensus<span className="dot">.</span>
          </span>
        </div>
        <p className="loading-subtitle">
          Local-first Catholic Scripture &amp; Patristic Context Graph
        </p>

        {error ? (
          <div className="loading-error">
            <p className="error">{error}</p>
            <p className="loading-hint">
              Generate the local snapshot with <code>python -m sensus_pipeline.export_snapshot</code>.
            </p>
            <button type="button" className="ctrl-btn primary" onClick={onRetry}>
              <RefreshCw size={14} />
              <span>Retry load</span>
            </button>
          </div>
        ) : (
          <>
            <div className="loading-bar-track" aria-hidden="true">
              <div className="loading-bar-fill" style={{ width: `${Math.max(8, progress.percent)}%` }} />
            </div>
            <div className="loading-status-row">
              <span>{progress.label}</span>
              <span className="mono">{progress.percent}%</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
