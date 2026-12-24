import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, Minimize2, Network, ScrollText, Sparkles } from "lucide-react";
import { bookName, formatAnchorRef, sortTranslations } from "./data/canon";
import { fetchSidecarHealth, type SidecarHealth } from "./data/sidecar";
import { fragmentGroup, loadSnapshot, type LoadProgress, type Snapshot } from "./data/snapshot";
import { useReadingPrefs, useTheme } from "./data/theme";
import { AskPane } from "./components/AskPane";
import { CommandPalette } from "./components/CommandPalette";
import { GraphPane } from "./components/GraphPane";
import { HeaderBar } from "./components/HeaderBar";
import { LoadingScreen } from "./components/LoadingScreen";
import { NavigationRail } from "./components/NavigationRail";
import { ReaderPane } from "./components/ReaderPane";
import { WitnessFathersPanel } from "./components/WitnessFathersPanel";

type HistoryEntry = {
  id: string;
  sourceKind: "bible" | "work";
  workId: string | null;
  group: string | null;
};

type DockTab = "graph" | "witness" | "ask";

const MAX_EXPANDED = 6;

export default function App() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState<LoadProgress>({
    step: 0,
    total: 7,
    label: "Initializing local corpus…",
    percent: 5,
  });
  const [error, setError] = useState<string | null>(null);

  // Navigation & focus state
  const [sourceKind, setSourceKind] = useState<"bible" | "work">("bible");
  const [workId, setWorkId] = useState<string | null>(null);
  const [workGroup, setWorkGroup] = useState<string | null>(null);
  const [book, setBook] = useState("Matt");
  const [chapter, setChapter] = useState(1);
  const [selected, setSelected] = useState<string>("cf:Matt.1:23");
  const [translation, setTranslation] = useState("drb");
  const [readingLayout, setReadingLayout] = useState<"single" | "parallel">("single");
  const [historyBack, setHistoryBack] = useState<HistoryEntry[]>([]);
  const [historyForward, setHistoryForward] = useState<HistoryEntry[]>([]);
  const [expanded, setExpanded] = useState<string[]>([]);

  // Workbench UI state
  const [railOpen, setRailOpen] = useState(() => (typeof window !== "undefined" ? window.innerWidth >= 1120 : true));
  const [dockTab, setDockTab] = useState<DockTab>("graph");
  const [dockMaximized, setDockMaximized] = useState(false);
  const [dockRatio, setDockRatio] = useState(0.48); // fraction of main area given to right dock
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Theme & typography
  const theme = useTheme();
  const { prefs: readingPrefs, update: updateReadingPrefs } = useReadingPrefs();

  // Sidecar health
  const [sidecarHealth, setSidecarHealth] = useState<SidecarHealth | null>(null);
  const [sidecarOnline, setSidecarOnline] = useState<boolean | null>(null);

  // Refs for stable callbacks/shortcuts
  const snapRef = useRef(snap);
  snapRef.current = snap;
  const stateRef = useRef({ selected, sourceKind, workId, workGroup, book, chapter });
  stateRef.current = { selected, sourceKind, workId, workGroup, book, chapter };
  const mainAreaRef = useRef<HTMLDivElement | null>(null);

  const refresh = useCallback(() => {
    setLoading(true);
    setError(null);
    loadSnapshot((p) => setLoadProgress(p))
      .then((s) => {
        setSnap(s);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Poll local AI sidecar health (cheap localhost GET)
  useEffect(() => {
    let alive = true;
    const check = () => {
      fetchSidecarHealth()
        .then((d) => {
          if (!alive) return;
          setSidecarHealth(d);
          setSidecarOnline(Boolean(d.ok));
        })
        .catch(() => {
          if (!alive) return;
          setSidecarOnline(false);
        });
    };
    check();
    const timer = window.setInterval(check, 15000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  // Derived data for current chapter / work
  const chapters = useMemo(() => {
    if (!snap) return [];
    const list = snap.anchorsByBook.get(book) ?? [];
    return [...new Set(list.map((a) => a.chapter))].sort((a, b) => a - b);
  }, [snap, book]);

  const chapterVerses = useMemo(() => {
    if (!snap) return [];
    return (snap.anchorsByBook.get(book) ?? []).filter((a) => a.chapter === chapter);
  }, [snap, book, chapter]);

  const chapterTranslations = useMemo(() => {
    const present = new Set<string>();
    for (const a of chapterVerses) {
      for (const v of snap?.versesByAnchor.get(a.id) ?? []) present.add(v.translation);
    }
    return sortTranslations(present);
  }, [snap, chapterVerses]);

  const activeWork = sourceKind === "work" && workId ? snap?.worksById.get(workId) ?? null : null;
  const workFragments = activeWork ? snap?.fragmentsByWork.get(activeWork.id) ?? [] : [];
  const workGroups = useMemo(() => [...new Set(workFragments.map(fragmentGroup))], [workFragments]);
  const activeGroup = workGroup ?? workGroups[0] ?? null;
  const groupFragments = useMemo(
    () => workFragments.filter((f) => fragmentGroup(f) === activeGroup),
    [workFragments, activeGroup]
  );

  const selectedAnchor = sourceKind === "bible" ? snap?.anchorsById.get(selected) : undefined;
  const witnessCount = useMemo(() => {
    if (!snap) return 0;
    if (selected.startsWith("cf:")) return snap.fragmentsByAnchor.get(selected)?.length ?? 0;
    return snap.anchorsByFragment.get(selected)?.length ?? 0;
  }, [snap, selected]);

  const snapshotCurrentEntry = (): HistoryEntry => ({
    id: stateRef.current.selected,
    sourceKind: stateRef.current.sourceKind,
    workId: stateRef.current.workId,
    group: stateRef.current.workGroup,
  });

  const applyEntry = useCallback((entry: HistoryEntry) => {
    setSourceKind(entry.sourceKind);
    setWorkId(entry.workId);
    setWorkGroup(entry.group);
    setSelected(entry.id);
    setExpanded([]);
    if (entry.sourceKind === "bible") {
      const a = snapRef.current?.anchorsById.get(entry.id);
      if (a) {
        setBook(a.book);
        setChapter(a.chapter);
      }
    }
  }, []);

  const navigate = useCallback((id: string) => {
    if (id === stateRef.current.selected) return;
    const s = snapRef.current;
    if (!s) return;

    if (id.startsWith("cf:")) {
      const anchor = s.anchorsById.get(id);
      if (!anchor) return;
      setHistoryBack((h) => [...h.slice(-60), snapshotCurrentEntry()]);
      setHistoryForward([]);
      setExpanded([]);
      setSourceKind("bible");
      setWorkId(null);
      setWorkGroup(null);
      setBook(anchor.book);
      setChapter(anchor.chapter);
      setSelected(id);
    } else {
      const frag = s.fragmentsById.get(id);
      if (!frag) return;
      setHistoryBack((h) => [...h.slice(-60), snapshotCurrentEntry()]);
      setHistoryForward([]);
      setExpanded([]);
      setSourceKind("work");
      setWorkId(frag.work);
      setWorkGroup(fragmentGroup(frag));
      setSelected(id);
    }
  }, []);

  const selectChapter = useCallback((bookOsis: string, ch: number) => {
    const s = snapRef.current;
    if (!s) return;
    const first = (s.anchorsByBook.get(bookOsis) ?? []).find((a) => a.chapter === ch);
    if (!first) return;
    if (first.id === stateRef.current.selected && stateRef.current.sourceKind === "bible") return;
    setHistoryBack((h) => [...h.slice(-60), snapshotCurrentEntry()]);
    setHistoryForward([]);
    setExpanded([]);
    setSourceKind("bible");
    setWorkId(null);
    setWorkGroup(null);
    setBook(bookOsis);
    setChapter(ch);
    setSelected(first.id);
  }, []);

  const selectWork = useCallback((wid: string, group?: string) => {
    const s = snapRef.current;
    if (!s) return;
    const frags = s.fragmentsByWork.get(wid) ?? [];
    if (!frags.length) return;
    const target = group ? frags.find((f) => fragmentGroup(f) === group) ?? frags[0] : frags[0];
    setHistoryBack((h) => [...h.slice(-60), snapshotCurrentEntry()]);
    setHistoryForward([]);
    setExpanded([]);
    setSourceKind("work");
    setWorkId(wid);
    setWorkGroup(fragmentGroup(target));
    setSelected(target.id);
  }, []);

  const goBack = useCallback(() => {
    setHistoryBack((prev) => {
      if (!prev.length) return prev;
      const target = prev[prev.length - 1];
      setHistoryForward((fwd) => [...fwd, snapshotCurrentEntry()]);
      applyEntry(target);
      return prev.slice(0, -1);
    });
  }, [applyEntry]);

  const goForward = useCallback(() => {
    setHistoryForward((prev) => {
      if (!prev.length) return prev;
      const target = prev[prev.length - 1];
      setHistoryBack((back) => [...back, snapshotCurrentEntry()]);
      applyEntry(target);
      return prev.slice(0, -1);
    });
  }, [applyEntry]);

  const expandNode = useCallback((id: string) => {
    if (!id.startsWith("cf:") || id === stateRef.current.selected) return;
    if (!snapRef.current?.anchorsById.has(id)) return;
    setExpanded((prev) => (prev.includes(id) || prev.length >= MAX_EXPANDED ? prev : [...prev, id]));
  }, []);

  // Keep translation valid when switching between OT/NT
  useEffect(() => {
    if (chapterTranslations.length && !chapterTranslations.includes(translation)) {
      setTranslation(chapterTranslations[0]);
    }
  }, [chapterTranslations, translation]);

  // Scroll focused verse/fragment into view (instant on first snapshot mount so font swap/layout cannot interrupt it)
  const didInitialScrollRef = useRef(false);
  useEffect(() => {
    if (!snap) return;
    const elId = sourceKind === "bible" ? `verse-${selected}` : `frag-${selected}`;
    const isInitial = !didInitialScrollRef.current;
    didInitialScrollRef.current = true;
    const scrollNow = () => {
      document.getElementById(elId)?.scrollIntoView({
        block: "center",
        behavior: isInitial ? "auto" : "smooth",
      });
    };
    const timer = window.setTimeout(() => {
      scrollNow();
      if (isInitial && document.fonts?.ready) {
        document.fonts.ready.then(scrollNow).catch(() => {});
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [snap, selected, sourceKind, workGroup, readingLayout]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (mod && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setRailOpen((v) => !v);
        return;
      }
      if (mod && e.key === "[") {
        e.preventDefault();
        goBack();
        return;
      }
      if (mod && e.key === "]") {
        e.preventDefault();
        goForward();
        return;
      }
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "SELECT" ||
          t.tagName === "TEXTAREA" ||
          t.isContentEditable ||
          t.closest("dialog"))
      ) {
        return;
      }
      const s = snapRef.current;
      if (!s) return;
      const delta = e.key === "ArrowRight" ? 1 : -1;
      if (stateRef.current.sourceKind === "bible") {
        const idx = s.anchors.findIndex((a) => a.id === stateRef.current.selected);
        const next = s.anchors[idx + delta];
        if (next) navigate(next.id);
      } else if (stateRef.current.workId) {
        const frags = s.fragmentsByWork.get(stateRef.current.workId) ?? [];
        const idx = frags.findIndex((f) => f.id === stateRef.current.selected);
        const next = frags[idx + delta];
        if (next) navigate(next.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goBack, goForward, navigate]);

  // Drag-to-resize split pane handle
  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const area = mainAreaRef.current;
    if (!area) return;
    const rect = area.getBoundingClientRect();
    const onMove = (ev: PointerEvent) => {
      const rightPx = rect.right - ev.clientX;
      const nextRatio = Math.min(0.72, Math.max(0.28, rightPx / rect.width));
      setDockRatio(nextRatio);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.classList.remove("resizing");
    };
    document.body.classList.add("resizing");
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const breadcrumbGroup = sourceKind === "bible" ? "Scripture" : activeWork?.short ?? "Library";
  const breadcrumbCurrent =
    sourceKind === "bible"
      ? selectedAnchor
        ? formatAnchorRef(selectedAnchor)
        : `${bookName(book)} ${chapter}`
      : activeGroup ?? activeWork?.title ?? "";

  const focusLabel =
    sourceKind === "bible"
      ? selectedAnchor
        ? formatAnchorRef(selectedAnchor)
        : `${bookName(book)} ${chapter}`
      : activeWork?.short ?? activeWork?.title ?? "";

  const isDark = theme.resolved === "dark";

  return (
    <div className="workbench">
      <HeaderBar
        snap={snap}
        loading={loading}
        railOpen={railOpen}
        onToggleRail={() => setRailOpen((v) => !v)}
        canBack={historyBack.length > 0}
        canForward={historyForward.length > 0}
        onBack={goBack}
        onForward={goForward}
        breadcrumbGroup={breadcrumbGroup}
        breadcrumbCurrent={breadcrumbCurrent}
        onOpenCommandPalette={() => setPaletteOpen(true)}
        onRefresh={refresh}
        themeChoice={theme.choice}
        resolvedTheme={theme.resolved}
        systemTheme={theme.system}
        onSetTheme={theme.setChoice}
        onQuickToggleTheme={theme.quickToggle}
        readingPrefs={readingPrefs}
        onUpdateReadingPrefs={updateReadingPrefs}
        sidecarHealth={sidecarHealth}
        sidecarOnline={sidecarOnline}
      />

      {!snap ? (
        <LoadingScreen progress={loadProgress} error={error} onRetry={refresh} />
      ) : (
        <div className="workspace-body">
          {railOpen && (
            <NavigationRail
              snap={snap}
              sourceKind={sourceKind}
              activeBook={book}
              activeChapter={chapter}
              activeWorkId={workId}
              activeGroup={activeGroup}
              onSelectChapter={selectChapter}
              onSelectWork={selectWork}
            />
          )}

          <div className="workspace-main" ref={mainAreaRef}>
            {!dockMaximized && (
              <div className="reader-slot" style={{ flex: `1 1 ${Math.round((1 - dockRatio) * 100)}%` }}>
                <ReaderPane
                  snap={snap}
                  sourceKind={sourceKind}
                  book={book}
                  chapter={chapter}
                  chapters={chapters}
                  chapterVerses={chapterVerses}
                  selected={selected}
                  translation={translation}
                  onChangeTranslation={setTranslation}
                  readingLayout={readingLayout}
                  onChangeReadingLayout={setReadingLayout}
                  onChangeChapter={(c) => selectChapter(book, c)}
                  onSelectNode={navigate}
                  onOpenWitnessTab={() => setDockTab("witness")}
                  onOpenGraphTab={() => setDockTab("graph")}
                  activeWork={activeWork}
                  workGroups={workGroups}
                  activeGroup={activeGroup}
                  groupFragments={groupFragments}
                  onSelectWorkGroup={(g) => workId && selectWork(workId, g)}
                  readingPrefs={readingPrefs}
                />
              </div>
            )}

            {!dockMaximized && (
              <div
                className="split-handle"
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize reader and study dock"
                tabIndex={0}
                onPointerDown={startResize}
                onKeyDown={(e) => {
                  if (e.key === "ArrowLeft") setDockRatio((r) => Math.min(0.72, r + 0.04));
                  if (e.key === "ArrowRight") setDockRatio((r) => Math.max(0.28, r - 0.04));
                }}
              />
            )}

            <aside
              className="study-dock"
              aria-label="Context graph, witnesses, and study assistant"
              style={{ flex: dockMaximized ? "1 1 100%" : `1 1 ${Math.round(dockRatio * 100)}%` }}
            >
              <div className="dock-header">
                <div className="dock-tabs" role="tablist" aria-label="Study dock views">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={dockTab === "graph"}
                    className={`dock-tab${dockTab === "graph" ? " active" : ""}`}
                    onClick={() => setDockTab("graph")}
                  >
                    <Network size={14} />
                    <span>Context Graph</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={dockTab === "witness"}
                    className={`dock-tab${dockTab === "witness" ? " active" : ""}`}
                    onClick={() => setDockTab("witness")}
                  >
                    <ScrollText size={14} />
                    <span>Witness &amp; Fathers</span>
                    {witnessCount > 0 && <span className="dock-badge">{witnessCount}</span>}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={dockTab === "ask"}
                    className={`dock-tab${dockTab === "ask" ? " active" : ""}`}
                    onClick={() => setDockTab("ask")}
                  >
                    <Sparkles size={14} />
                    <span>Ask</span>
                  </button>
                </div>

                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setDockMaximized((v) => !v)}
                  title={dockMaximized ? "Restore split view" : "Expand study dock"}
                  aria-label={dockMaximized ? "Restore split view" : "Expand study dock"}
                >
                  {dockMaximized ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                </button>
              </div>

              <div className="dock-content">
                {dockTab === "graph" && (
                  <GraphPane
                    snap={snap}
                    selected={selected}
                    expanded={expanded}
                    isDark={isDark}
                    onNavigate={navigate}
                    onExpand={expandNode}
                    onRemoveExpanded={(id) => setExpanded((prev) => prev.filter((x) => x !== id))}
                    onClearExpanded={() => setExpanded([])}
                  />
                )}
                {dockTab === "witness" && (
                  <WitnessFathersPanel snap={snap} selected={selected} onNavigate={navigate} />
                )}
                {dockTab === "ask" && (
                  <AskPane
                    snap={snap}
                    focusId={sourceKind === "bible" ? selected : null}
                    focusLabel={focusLabel}
                    sidecarOnline={sidecarOnline}
                    sidecarHealth={sidecarHealth}
                    onNavigate={navigate}
                    onSidecarState={setSidecarOnline}
                  />
                )}
              </div>
            </aside>
          </div>

          <CommandPalette
            open={paletteOpen}
            onClose={() => setPaletteOpen(false)}
            snap={snap}
            sidecarOnline={sidecarOnline}
            onNavigateNode={navigate}
            onSelectBook={(osis) => selectChapter(osis, 1)}
            onSelectWork={(wid) => selectWork(wid)}
          />
        </div>
      )}
    </div>
  );
}
