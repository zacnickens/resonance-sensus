// Lectio P1 shell: Reader (parallel translations) + Context Graph Explorer
// over the static snapshot. P2 swaps loadSnapshot() for the sidecar API.
import { useEffect, useMemo, useRef, useState } from "react";
import cytoscape from "cytoscape";
import fcose from "cytoscape-fcose";
import CytoscapeComponent from "react-cytoscapejs";
import type { Core, ElementDefinition, EventObject } from "cytoscape";
import { loadSnapshot, type Anchor, type Snapshot } from "./snapshot";

cytoscape.use(fcose);

const TRANSLATION_LABEL: Record<string, string> = {
  drb: "Douay-Rheims",
  vulg: "Vulgate",
  sblgnt: "Greek NT",
};

const EDGE_COLOR: Record<string, string> = {
  CROSS_REFERENCES: "#5b8def",
  COMMENTS_ON: "#d9a441",
  WORK_QUOTES: "#b565d8",
  QUOTES: "#43b581",
  FULFILLS: "#43b581",
  ALLUDES_TO: "#8892a0",
  PARALLEL: "#8892a0",
};

const MAX_NEIGHBORS = 24;

// fcose: force-directed, spreads across the bounding box, deterministic enough for small graphs.
const GRAPH_LAYOUT = {
  name: "fcose",
  animate: false,
  fit: true,
  padding: 40,
  nodeRepulsion: 12000,
  idealEdgeLength: 130,
  edgeElasticity: 0.45,
  gravity: 0.25,
  numIter: 2500,
  randomize: true,
};

const STYLESHEET = [
  { selector: "node", style: { label: "data(label)", color: "#cfd6e0", "font-size": "9px", "text-wrap": "wrap", "text-max-width": "90px" } },
  { selector: 'node[kind = "center"]', style: { shape: "star", "background-color": "#e8c977", width: 30, height: 30, "font-size": "12px" } },
  { selector: 'node[kind = "anchor"]', style: { shape: "ellipse", "background-color": "#3d74c9", width: 18, height: 18 } },
  { selector: 'node[kind = "fragment"]', style: { shape: "round-rectangle", "background-color": "#a3702c", width: 16, height: 11 } },
  { selector: "node:selected", style: { "border-width": 2, "border-color": "#fff" } },
  { selector: "edge", style: { width: 1.4, "line-color": "data(color)", opacity: "data(opacity)", "target-arrow-shape": "triangle", "target-arrow-color": "data(color)", "curve-style": "bezier", "line-style": "solid" } },
  { selector: "edge[dashed = true]", style: { "line-style": "dashed" } },
  { selector: "edge:selected", style: { width: 3, label: "data(type)", "font-size": "8px", color: "#c8cfd8", "text-background-color": "#14161a", "text-background-opacity": 0.9, "text-background-padding": "2px" } },
];

type EdgeDetail = {
  type: string;
  method: string;
  confidence: number;
  evidence: string;
  source: string;
  fromLabel: string;
  toLabel: string;
  count: number;
};

export default function App() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [book, setBook] = useState("Matt");
  const [chapter, setChapter] = useState(1);
  const [selected, setSelected] = useState<string>("cf:Matt.1:23");
  const [showComments, setShowComments] = useState(true);
  const [edgeSel, setEdgeSel] = useState<EdgeDetail | null>(null);
  const [translation, setTranslation] = useState("drb");
  const cyRef = useRef<Core | null>(null);

  useEffect(() => {
    loadSnapshot().then(setSnap).catch((e) => setError(String(e)));
  }, []);

  const chapters = useMemo(() => {
    if (!snap) return [];
    return [...new Set(snap.anchors.filter((a) => a.book === book).map((a) => a.chapter))];
  }, [snap, book]);

  const chapterVerses = useMemo(() => {
    if (!snap) return [];
    return snap.anchors.filter((a) => a.book === book && a.chapter === chapter);
  }, [snap, book, chapter]);

  const chapterTranslations = useMemo(() => {
    const present = new Set<string>();
    for (const a of chapterVerses) for (const v of snap?.versesByAnchor.get(a.id) ?? []) present.add(v.translation);
    return ["drb", "vulg", "sblgnt"].filter((t) => present.has(t));
  }, [snap, chapterVerses]);

  const selectedAnchor: Anchor | undefined = snap?.anchorsById.get(selected);

  const graph = useMemo(() => {
    if (!snap || !selectedAnchor) return { elements: [] as ElementDefinition[], byId: new Map<string, EdgeDetail>() };
    const a = selectedAnchor;
    const label = (id: string): string => {
      const frag = snap.fragmentsById.get(id);
      if (frag) return `${frag.father ?? "?"} ¶`;
      const anchor = snap.anchorsById.get(id);
      return anchor ? `${anchor.book} ${anchor.chapter}:${anchor.verse}` : id.slice(0, 18);
    };

    const rawEdges = (snap.edgesByAnchor.get(a.id) ?? [])
      .filter((e) => (showComments ? true : !["COMMENTS_ON", "WORK_QUOTES"].includes(e.type)))
      .sort((x, y) => y.provenance.confidence - x.provenance.confidence);
    // One edge per (neighbor, type): aggregate duplicates (e.g. the xref stored
    // in both directions), keeping the highest-confidence provenance.
    const byPair = new Map<string, { e: (typeof rawEdges)[number]; count: number }>();
    for (const e of rawEdges) {
      const other = e.src === a.id ? e.dst : e.src;
      const key = `${other}|${e.type}`;
      const cur = byPair.get(key);
      if (cur) cur.count += 1;
      else byPair.set(key, { e, count: 1 });
    }

    const elements: ElementDefinition[] = [
      { data: { id: a.id, label: `★ ${a.book} ${a.chapter}:${a.verse}`, kind: "center" } },
    ];
    const byId = new Map<string, EdgeDetail>();
    let i = 0;
    for (const { e, count } of byPair.values()) {
      if (i >= MAX_NEIGHBORS) break;
      const other = e.src === a.id ? e.dst : e.src;
      const kind = other.startsWith("catena.") ? "fragment" : "anchor";
      elements.push({ data: { id: other, label: label(other), kind } });
      const eid = `e${i}`;
      byId.set(eid, {
        type: e.type,
        method: e.provenance.method,
        confidence: e.provenance.confidence,
        evidence: e.provenance.evidence,
        source: e.provenance.source,
        fromLabel: label(e.src),
        toLabel: label(e.dst),
        count,
      });
      elements.push({
        data: {
          id: eid,
          source: a.id,
          target: other,
          type: e.type,
          color: EDGE_COLOR[e.type] ?? "#666",
          opacity: 0.25 + 0.75 * e.provenance.confidence,
          dashed: e.provenance.method !== "curated",
        },
      });
      i += 1;
    }
    return { elements, byId };
  }, [snap, selectedAnchor, showComments]);

  // Re-run the layout and reset the viewport whenever the graph changes.
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy || graph.elements.length === 0) return;
    cy.layout(GRAPH_LAYOUT as never).run();
    cy.fit(undefined, 40);
  }, [graph]);

  const fitGraph = () => cyRef.current?.fit(undefined, 40);
  const zoomBy = (factor: number) => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.zoom({ level: cy.zoom() * factor, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
  };
  const resetLayout = () => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.layout(GRAPH_LAYOUT as never).run();
    cy.fit(undefined, 40);
  };

  const onCy = (cy: Core) => {
    cyRef.current = cy;
    cy.removeListener("tap");
    cy.on("tap", "node", (evt: EventObject) => {
      const id = String(evt.target.id());
      if (id.startsWith("cf:")) {
        setSelected(id);
        setEdgeSel(null);
      }
    });
    cy.on("tap", "edge", (evt: EventObject) => {
      setEdgeSel(graph.byId.get(String(evt.target.id())) ?? null);
    });
    cy.on("tap", (evt: EventObject) => {
      if (evt.target === cy) {
        setEdgeSel(null);
        cy.edges().unselect();
      }
    });
  };

  // Keep the focus verse inside the chapter being read.
  useEffect(() => {
    if (chapterVerses.length && !chapterVerses.some((a) => a.id === selected)) {
      setSelected(chapterVerses[0].id);
      setEdgeSel(null);
    }
    // `selected` intentionally read from closure: only chapter changes trigger this.
  }, [chapterVerses]);

  // Reading translation falls back when a chapter lacks it (e.g. Greek in the OT).
  useEffect(() => {
    if (chapterTranslations.length && !chapterTranslations.includes(translation)) {
      setTranslation(chapterTranslations[0]);
    }
  }, [chapterTranslations, translation]);

  // Bring the focused verse into view when selection changes (graph click, pill, verse click).
  useEffect(() => {
    document.getElementById(`verse-${selected}`)?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  const chapterIdx = chapters.indexOf(chapter);
  const goChapter = (delta: number) => {
    const next = chapters[chapterIdx + delta];
    if (next !== undefined) setChapter(next);
  };

  return (
    <div className="app">
      {/* ── Horizontal selector bar ─────────────────────────────────── */}
      <header className="topbar">
        <h1 className="brand">
          Lectio<span className="dot">.</span>
        </h1>
        <span className="meta">
          {snap ? `${snap.meta.counts.edges.toLocaleString()} edges · ${snap.meta.translations.join(" / ")}` : "loading…"}
        </span>
        <div className="selectors">
          <select value={book} onChange={(e) => { setBook(e.target.value); setChapter(1); }}>
            {snap?.books.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
          <select value={chapter} onChange={(e) => setChapter(Number(e.target.value))}>
            {chapters.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <div className="verse-strip">
            {chapterVerses.map((a) => (
              <button key={a.id} className={`pill${a.id === selected ? " active" : ""}`} onClick={() => { setSelected(a.id); setEdgeSel(null); }}>
                {a.verse}
              </button>
            ))}
          </div>
        </div>
      </header>

      {error && <p className="error">{error} — run `python -m lectio_pipeline.export_snapshot` first.</p>}

      {snap && (
        <div className="panels">
          {/* ── Reading pane ─────────────────────────────────────────── */}
          <section className="panel">
            <h2 className="panel-title">
              <span className="ref">{book} {chapter}</span>
              <span className="chapter-nav">
                <button className="ctrl-btn" onClick={() => goChapter(-1)} disabled={chapterIdx <= 0} title="Previous chapter">‹</button>
                <button className="ctrl-btn" onClick={() => goChapter(1)} disabled={chapterIdx >= chapters.length - 1} title="Next chapter">›</button>
              </span>
            </h2>
            <div className="translation-tabs">
              {chapterTranslations.map((t) => (
                <button key={t} className={`tab${t === translation ? " active" : ""}`} onClick={() => setTranslation(t)}>
                  {TRANSLATION_LABEL[t] ?? t}
                </button>
              ))}
            </div>
            <div className="reading-body">
              {chapterVerses.map((a) => {
                const v = (snap.versesByAnchor.get(a.id) ?? []).find((x) => x.translation === translation);
                if (!v) return null;
                return (
                  <p
                    key={a.id}
                    id={`verse-${a.id}`}
                    className={`verse-row${a.id === selected ? " selected" : ""}`}
                    onClick={() => { setSelected(a.id); setEdgeSel(null); }}
                  >
                    <sup className="vnum">{a.verse}</sup> {v.text}
                  </p>
                );
              })}
            </div>

            <h3 className="section-title">
              Parallel witness{selectedAnchor ? ` · ${selectedAnchor.chapter}:${selectedAnchor.verse}` : ""}
            </h3>
            {selectedAnchor && (snap.versesByAnchor.get(selectedAnchor.id) ?? []).map((v) => (
              <div key={v.id} className="reader-verse">
                <span className="translation-badge">{TRANSLATION_LABEL[v.translation] ?? v.translation}</span>
                <div className="verse-text">{v.text}</div>
              </div>
            ))}

            <h3 className="section-title">Patristic commentary</h3>
            {(snap.fragmentsByAnchor.get(selected) ?? []).slice(0, 8).map((f) => (
              <details key={f.id} className="commentary">
                <summary>{f.label}</summary>
                <p>{f.text}</p>
              </details>
            ))}
            {!(snap.fragmentsByAnchor.get(selected) ?? []).length && (
              <p className="empty">No commentary mapped to this verse yet.</p>
            )}
          </section>

          {/* ── Graph pane ───────────────────────────────────────────── */}
          <section className="panel">
            <div className="graph-head">
              <h2 className="panel-title">Context graph</h2>
              <label className="toggle">
                <input type="checkbox" checked={showComments} onChange={(e) => setShowComments(e.target.checked)} />
                patristic commentary
              </label>
            </div>
            <div className="graph-toolbar">
              <button className="ctrl-btn" onClick={() => zoomBy(1.3)} title="Zoom in">+</button>
              <button className="ctrl-btn" onClick={() => zoomBy(1 / 1.3)} title="Zoom out">−</button>
              <button className="ctrl-btn" onClick={fitGraph} title="Fit graph to view">Fit</button>
              <button className="ctrl-btn" onClick={resetLayout} title="Re-run layout">Reset</button>
            </div>
            <CytoscapeComponent
              elements={graph.elements}
              stylesheet={STYLESHEET as never}
              className="graph-box"
              layout={GRAPH_LAYOUT as never}
              cy={onCy}
            />
            <div className="legend">
              <span className="legend-item"><span className="swatch" style={{ borderColor: EDGE_COLOR.CROSS_REFERENCES }} /> cross-reference</span>
              <span className="legend-item"><span className="swatch" style={{ borderColor: EDGE_COLOR.COMMENTS_ON }} /> commentary</span>
              <span className="legend-item"><span className="swatch" style={{ borderColor: EDGE_COLOR.WORK_QUOTES }} /> patristic citation</span>
              <span className="legend-item"><span className="swatch dashed" style={{ borderColor: "#8892a0" }} /> computed / inferred</span>
            </div>

            {/* Edge annotation: provenance of the clicked relation */}
            <div className={`edge-annotation${edgeSel ? "" : " empty"}`}>
              {edgeSel ? (
                <>
                  <div className="row1">
                    <span className="etype" style={{ color: EDGE_COLOR[edgeSel.type] ?? "#cfd6e0" }}>{edgeSel.type}</span>
                    <span className={`method ${edgeSel.method}`}>{edgeSel.method}</span>
                    <span>confidence {(edgeSel.confidence * 100).toFixed(0)}%</span>
                    <span style={{ color: "#6d7580" }}>source: {edgeSel.source}</span>
                    {edgeSel.count > 1 && <span style={{ color: "#6d7580" }}>×{edgeSel.count} merged</span>}
                  </div>
                  <div className="endpoints">{edgeSel.fromLabel} → {edgeSel.toLabel}</div>
                  <div className="evidence">evidence: {edgeSel.evidence || "—"}</div>
                </>
              ) : (
                "Click a relation to see its provenance (method, confidence, evidence)."
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
