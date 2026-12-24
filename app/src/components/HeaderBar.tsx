import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronRight,
  Monitor,
  Moon,
  PanelLeft,
  PanelLeftClose,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  Type,
} from "lucide-react";
import type { Snapshot } from "../data/snapshot";
import type { SidecarHealth } from "../data/sidecar";
import type { ReadingPrefs, ResolvedTheme, ThemeChoice } from "../data/theme";

type Props = {
  snap: Snapshot | null;
  loading: boolean;
  railOpen: boolean;
  onToggleRail: () => void;
  canBack: boolean;
  canForward: boolean;
  onBack: () => void;
  onForward: () => void;
  breadcrumbGroup: string;
  breadcrumbCurrent: string;
  onOpenCommandPalette: () => void;
  onRefresh: () => void;
  themeChoice: ThemeChoice;
  resolvedTheme: ResolvedTheme;
  systemTheme: ResolvedTheme;
  onSetTheme: (t: ThemeChoice) => void;
  onQuickToggleTheme: () => void;
  readingPrefs: ReadingPrefs;
  onUpdateReadingPrefs: (patch: Partial<ReadingPrefs>) => void;
  sidecarHealth: SidecarHealth | null;
  sidecarOnline: boolean | null;
};

export function HeaderBar({
  snap,
  loading,
  railOpen,
  onToggleRail,
  canBack,
  canForward,
  onBack,
  onForward,
  breadcrumbGroup,
  breadcrumbCurrent,
  onOpenCommandPalette,
  onRefresh,
  themeChoice,
  resolvedTheme,
  systemTheme,
  onSetTheme,
  onQuickToggleTheme,
  readingPrefs,
  onUpdateReadingPrefs,
  sidecarHealth,
  sidecarOnline,
}: Props) {
  const [openPopover, setOpenPopover] = useState<"appearance" | "status" | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openPopover) return;
    const onDown = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        setOpenPopover(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenPopover(null);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [openPopover]);

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="icon-btn"
          onClick={onToggleRail}
          title={railOpen ? "Hide navigation rail (⌘B)" : "Show navigation rail (⌘B)"}
          aria-label={railOpen ? "Hide navigation rail" : "Show navigation rail"}
          aria-pressed={railOpen}
        >
          {railOpen ? <PanelLeftClose size={16} /> : <PanelLeft size={16} />}
        </button>

        <div className="brand-lockup">
          <BookOpen size={15} className="brand-icon" aria-hidden="true" />
          <h1 className="brand">
            Resonance Sensus<span className="dot">.</span>
          </h1>
        </div>

        <div className="nav-history" role="group" aria-label="Navigation history">
          <button
            type="button"
            className="icon-btn"
            onClick={onBack}
            disabled={!canBack}
            title="Back (⌘[)"
            aria-label="Back to previous passage"
          >
            <ArrowLeft size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onForward}
            disabled={!canForward}
            title="Forward (⌘])"
            aria-label="Forward to next passage"
          >
            <ArrowRight size={15} />
          </button>
        </div>
      </div>

      {/* Central command palette / quick jump trigger */}
      <button
        type="button"
        className="cmd-trigger"
        onClick={onOpenCommandPalette}
        disabled={!snap}
        title="Jump to passage, work, or search corpus (⌘K)"
      >
        <Search size={14} className="cmd-trigger-icon" aria-hidden="true" />
        <span className="cmd-crumb">
          <span className="cmd-crumb-group">{breadcrumbGroup}</span>
          {breadcrumbCurrent && (
            <>
              <ChevronRight size={12} className="cmd-crumb-sep" aria-hidden="true" />
              <span className="cmd-crumb-current">{breadcrumbCurrent}</span>
            </>
          )}
        </span>
        <kbd className="kbd">⌘K</kbd>
      </button>

      {/* Right controls */}
      <div className="topbar-right" ref={popRef}>
        {/* Quick light/dark toggle */}
        <button
          type="button"
          className="icon-btn"
          onClick={onQuickToggleTheme}
          title={resolvedTheme === "dark" ? "Switch to Warm Vellum light theme" : "Switch to Scriptorium Dark theme"}
          aria-label={resolvedTheme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
        >
          {resolvedTheme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
        </button>

        {/* Typography & Appearance popover */}
        <div className="popover-anchor">
          <button
            type="button"
            className={`icon-btn${openPopover === "appearance" ? " active" : ""}`}
            onClick={() => setOpenPopover((p) => (p === "appearance" ? null : "appearance"))}
            title="Typography & appearance"
            aria-label="Typography and appearance settings"
            aria-expanded={openPopover === "appearance"}
          >
            <Type size={15} />
          </button>

          {openPopover === "appearance" && (
            <div className="popover-panel" role="dialog" aria-label="Appearance settings">
              <div className="popover-section">
                <span className="popover-label">Color Theme</span>
                <div className="segmented segmented-full" role="radiogroup" aria-label="Color theme">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={themeChoice === "system"}
                    className={`seg-btn${themeChoice === "system" ? " active" : ""}`}
                    onClick={() => onSetTheme("system")}
                    title={`Follow OS (${systemTheme})`}
                  >
                    <Monitor size={13} />
                    <span>Auto</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={themeChoice === "light"}
                    className={`seg-btn${themeChoice === "light" ? " active" : ""}`}
                    onClick={() => onSetTheme("light")}
                  >
                    <Sun size={13} />
                    <span>Vellum</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={themeChoice === "dark"}
                    className={`seg-btn${themeChoice === "dark" ? " active" : ""}`}
                    onClick={() => onSetTheme("dark")}
                  >
                    <Moon size={13} />
                    <span>Dark</span>
                  </button>
                </div>
              </div>

              <div className="popover-section">
                <div className="popover-row">
                  <span className="popover-label">Reading Size</span>
                  <span className="popover-val">{readingPrefs.fontSize}px</span>
                </div>
                <div className="font-size-row">
                  <button
                    type="button"
                    className="ctrl-btn"
                    onClick={() => onUpdateReadingPrefs({ fontSize: Math.max(14, readingPrefs.fontSize - 1) })}
                    disabled={readingPrefs.fontSize <= 14}
                  >
                    A−
                  </button>
                  <input
                    type="range"
                    min={14}
                    max={22}
                    step={1}
                    value={readingPrefs.fontSize}
                    onChange={(e) => onUpdateReadingPrefs({ fontSize: Number(e.target.value) })}
                    aria-label="Reading font size"
                  />
                  <button
                    type="button"
                    className="ctrl-btn"
                    onClick={() => onUpdateReadingPrefs({ fontSize: Math.min(22, readingPrefs.fontSize + 1) })}
                    disabled={readingPrefs.fontSize >= 22}
                  >
                    A+
                  </button>
                </div>
              </div>

              <div className="popover-section">
                <span className="popover-label">Reading Width</span>
                <div className="segmented segmented-full">
                  {(["compact", "comfortable", "wide"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`seg-btn${readingPrefs.measure === m ? " active" : ""}`}
                      onClick={() => onUpdateReadingPrefs({ measure: m })}
                    >
                      {m === "compact" ? "Narrow" : m === "comfortable" ? "Book" : "Wide"}
                    </button>
                  ))}
                </div>
              </div>

              <label className="popover-check">
                <input
                  type="checkbox"
                  checked={readingPrefs.showMarginHints}
                  onChange={(e) => onUpdateReadingPrefs({ showMarginHints: e.target.checked })}
                />
                <span>Show cross-ref &amp; Fathers margin counts</span>
              </label>
            </div>
          )}
        </div>

        {/* Local Corpus & AI Sidecar Status Pill */}
        <div className="popover-anchor">
          <button
            type="button"
            className={`status-pill${openPopover === "status" ? " active" : ""}`}
            onClick={() => setOpenPopover((p) => (p === "status" ? null : "status"))}
            aria-expanded={openPopover === "status"}
            title="Local corpus & AI sidecar status"
          >
            <span
              className={`status-dot ${
                sidecarOnline === true ? "online" : sidecarOnline === false ? "offline" : "checking"
              }`}
              aria-hidden="true"
            />
            <span className="status-text">
              {sidecarOnline === true
                ? sidecarHealth?.model_resolved ?? "Local AI"
                : sidecarOnline === false
                  ? "Offline corpus"
                  : "Checking…"}
            </span>
          </button>

          {openPopover === "status" && (
            <div className="popover-panel popover-wide" role="dialog" aria-label="Corpus and sidecar status">
              <div className="popover-section">
                <div className="popover-row">
                  <span className="popover-label">Local AI Sidecar</span>
                  <span className={`badge-inline ${sidecarOnline ? "ok" : "warn"}`}>
                    <Sparkles size={11} />
                    {sidecarOnline ? "Connected" : "Offline"}
                  </span>
                </div>
                {sidecarOnline && sidecarHealth ? (
                  <dl className="status-dl">
                    <dt>Model</dt>
                    <dd>{sidecarHealth.model_resolved ?? sidecarHealth.model_preferred ?? "—"}</dd>
                    <dt>Ollama</dt>
                    <dd>{sidecarHealth.ollama_reachable ? "Reachable" : "Not reachable"}</dd>
                    <dt>Graph DB</dt>
                    <dd className="mono-trunc">{sidecarHealth.db ?? "Kuzu local"}</dd>
                  </dl>
                ) : (
                  <div className="status-offline-note">
                    <span>Reading &amp; graph run 100% offline. Start sidecar for Ask &amp; Kuzu search:</span>
                    <code>cd pipeline &amp;&amp; ../.venv/bin/python -m sensus_pipeline.sidecar</code>
                  </div>
                )}
              </div>

              {snap && (
                <div className="popover-section">
                  <span className="popover-label">Loaded Snapshot</span>
                  <dl className="status-dl">
                    <dt>Anchors</dt>
                    <dd>{snap.meta.counts.anchors.toLocaleString()}</dd>
                    <dt>Verses</dt>
                    <dd>{snap.meta.counts.verses.toLocaleString()} ({snap.meta.translations.join(" / ")})</dd>
                    <dt>Library</dt>
                    <dd>{snap.works.length} works · {snap.meta.counts.fragments.toLocaleString()} fragments</dd>
                    <dt>Graph</dt>
                    <dd>{snap.meta.counts.edges.toLocaleString()} provenance edges</dd>
                  </dl>
                </div>
              )}

              <button
                type="button"
                className="ctrl-btn full-width-btn"
                onClick={() => {
                  setOpenPopover(null);
                  onRefresh();
                }}
                disabled={loading}
              >
                <RefreshCw size={13} className={loading ? "spin" : ""} />
                <span>{loading ? "Reloading snapshot…" : "Reload snapshot from disk"}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
