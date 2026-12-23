// Lectio P1 shell: Reader (parallel translations) + Context Graph Explorer
// over the static snapshot. P2 swaps loadSnapshot() for the sidecar API.
import { useEffect, useMemo, useState } from "react";
import CytoscapeComponent from "react-cytoscapejs";
import type { Core, ElementDefinition, EventObject } from "cytoscape";
import { loadSnapshot, type Anchor, type Snapshot } from "./snapshot";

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

// Force-directed layout: spreads nodes across the whole canvas.
const GRAPH_LAYOUT = {
  name: "cose",
  animate: false,
  fit: true,
  padding: 40,
  nodeRepulsion: () => 20000,
  idealEdgeLength: () => 110,
  edgeElasticity: () => 120,
  gravity: 0.2,
  numIter: 1500,
  initialTemp: 200,
  coolingFactor: 0.95,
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
};

const panel: React.CSSProperties = {
  border: "1px solid #333842",
  borderRadius: 8,
  padding: "0.75rem 1rem",
  background: "#1b1e24",
  overflow: "auto",
};
const heading: React.CSSProperties = { margin: "0 0 0.5rem", fontSize: "0.95rem", color: "#cfd6e0" };
const selectStyle: React.CSSProperties = {
  background: "#242a33",
  color: "#eee",
  border: "1px solid #333842",
  borderRadius: 4,
  padding: "0.3rem 0.5rem",
  fontSize: "0.85rem",
};
const pill = (active: boolean): React.CSSProperties => ({
  background: active ? "#2d3646" : "transparent",
  border: "1px solid " + (active ? "#4a5870" : "#2a2f38"),
  color: active ? "#fff" : "#98a1ad",
  padding: "0.15rem 0.55rem",
  borderRadius: 999,
  cursor: "pointer",
  fontSize: "0.75rem",
  flex: "0 0 auto",
});

export default function App() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [book, setBook] = useState("Matt");
  const [chapter, setChapter] = useState(1);
  const [selected, setSelected] = useState<string>("cf:Matt.1:23");
  const [showComments, setShowComments] = useState(true);
  const [edgeSel, setEdgeSel] = useState<EdgeDetail | null>(null);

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
    const edges = (snap.edgesByAnchor.get(a.id) ?? [])
      .filter((e) => (showComments ? true : !["COMMENTS_ON", "WORK_QUOTES"].includes(e.type)))
      .sort((x, y) => y.provenance.confidence - x.provenance.confidence)
      .slice(0, MAX_NEIGHBORS);

    const elements: ElementDefinition[] = [
      { data: { id: a.id, label: `★ ${a.book} ${a.chapter}:${a.verse}`, kind: "center" } },
    ];
    const byId = new Map<string, EdgeDetail>();
    const seen = new Set<string>();
    edges.forEach((e, i) => {
      const other = e.src === a.id ? e.dst : e.src;
      const kind = other.startsWith("catena.") ? "fragment" : "anchor";
      if (!seen.has(other)) {
        seen.add(other);
        elements.push({ data: { id: other, label: label(other), kind } });
      }
      const eid = `e${i}:${e.src}|${e.dst}|${e.type}`;
      byId.set(eid, {
        type: e.type,
        method: e.provenance.method,
        confidence: e.provenance.confidence,
        evidence: e.provenance.evidence,
        source: e.provenance.source,
        fromLabel: label(e.src),
        toLabel: label(e.dst),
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
    });
    return { elements, byId };
  }, [snap, selectedAnchor, showComments]);

  const onCy = (cy: Core) => {
    cy.removeListener("tap");
    cy.on("tap", "node", (evt: EventObject) => {
      const id = String(evt.target.id());
      if (id.startsWith("cf:")) {
        setSelected(id);
        setEdgeSel(null);
      }
    });
    cy.on("tap", "edge", (evt: EventObject) => {
      const eid = String(evt.target.id());
      setEdgeSel(graph.byId.get(eid) ?? null);
    });
    cy.on("tap", (evt: EventObject) => {
      if (evt.target === cy) setEdgeSel(null);
    });
  };

  return (
    <div style={{ fontFamily: "system-ui", padding: "1rem", color: "#eee", background: "#14161a", minHeight: "100vh" }}>
      {/* ── Horizontal selector bar ─────────────────────────────────── */}
      <header style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "0.75rem", flexWrap: "wrap" }}>
        <h1 style={{ margin: 0, fontSize: "1.2rem", flex: "0 0 auto" }}>Lectio</h1>
        <span style={{ color: "#6d7580", fontSize: "0.75rem", flex: "0 0 auto" }}>
          {snap ? `${snap.meta.counts.edges.toLocaleString()} edges · ${snap.meta.translations.join(" / ")}` : "loading…"}
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flex: "1 1 auto", minWidth: 0 }}>
          <select value={book} onChange={(e) => { setBook(e.target.value); setChapter(1); }} style={selectStyle}>
            {snap?.books.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
          <select value={chapter} onChange={(e) => setChapter(Number(e.target.value))} style={selectStyle}>
            {chapters.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <div style={{ display: "flex", gap: "0.3rem", overflowX: "auto", paddingBottom: "0.15rem", minWidth: 0 }}>
            {chapterVerses.map((a) => (
              <button key={a.id} style={pill(a.id === selected)} onClick={() => { setSelected(a.id); setEdgeSel(null); }}>
                {a.verse}
              </button>
            ))}
          </div>
        </div>
      </header>
      {error && <p style={{ color: "#e06c75" }}>{error} — run `python -m lectio_pipeline.export_snapshot` first.</p>}

      {snap && (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: "0.75rem" }}>
          {/* ── Reading pane ─────────────────────────────────────────── */}
          <section style={panel}>
            <h2 style={heading}>{selectedAnchor ? `${selectedAnchor.book} ${selectedAnchor.chapter}:${selectedAnchor.verse}` : "Reader"}</h2>
            {selectedAnchor && (snap.versesByAnchor.get(selectedAnchor.id) ?? []).map((v) => (
              <div key={v.id} style={{ marginBottom: "0.7rem" }}>
                <div style={{ fontSize: "0.68rem", color: "#8b93a0", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                  {TRANSLATION_LABEL[v.translation] ?? v.translation}
                </div>
                <div style={{ fontSize: "0.9rem", lineHeight: 1.5 }}>{v.text}</div>
              </div>
            ))}
            <h2 style={{ ...heading, marginTop: "1rem" }}>Patristic commentary</h2>
            {(snap.fragmentsByAnchor.get(selected) ?? []).slice(0, 8).map((f) => (
              <details key={f.id} style={{ marginTop: "0.4rem", fontSize: "0.8rem", color: "#b9c1cc" }}>
                <summary style={{ cursor: "pointer", color: "#d9a441" }}>{f.label}</summary>
                <p style={{ lineHeight: 1.5 }}>{f.text}</p>
              </details>
            ))}
            {!(snap.fragmentsByAnchor.get(selected) ?? []).length && (
              <p style={{ color: "#6d7580", fontSize: "0.8rem" }}>No commentary mapped to this verse yet.</p>
            )}
          </section>

          {/* ── Graph pane ───────────────────────────────────────────── */}
          <section style={{ ...panel, display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "1rem", marginBottom: "0.4rem" }}>
              <h2 style={{ ...heading, margin: 0 }}>Context graph</h2>
              <label style={{ fontSize: "0.75rem", color: "#98a1ad", display: "flex", gap: "0.3rem", alignItems: "center" }}>
                <input type="checkbox" checked={showComments} onChange={(e) => setShowComments(e.target.checked)} /> patristic commentary
              </label>
            </div>
            <CytoscapeComponent
              elements={graph.elements}
              stylesheet={STYLESHEET as never}
              style={{ flex: 1, minHeight: 420, background: "#171a1f", borderRadius: 6 }}
              layout={GRAPH_LAYOUT as never}
              cy={onCy}
            />
            {/* Edge annotation: provenance of the clicked relation */}
            <div style={{ minHeight: 64, marginTop: "0.5rem", borderTop: "1px solid #2a2f38", paddingTop: "0.5rem", fontSize: "0.78rem", color: "#b9c1cc" }}>
              {edgeSel ? (
                <>
                  <div style={{ display: "flex", gap: "0.6rem", alignItems: "baseline", marginBottom: "0.25rem" }}>
                    <strong style={{ color: EDGE_COLOR[edgeSel.type] ?? "#cfd6e0" }}>{edgeSel.type}</strong>
                    <span style={{ color: edgeSel.method === "curated" ? "#43b581" : edgeSel.method === "computed" ? "#d9a441" : "#b565d8" }}>
                      {edgeSel.method}
                    </span>
                    <span>confidence {(edgeSel.confidence * 100).toFixed(0)}%</span>
                    <span style={{ color: "#6d7580" }}>source: {edgeSel.source}</span>
                  </div>
                  <div style={{ marginBottom: "0.15rem" }}>{edgeSel.fromLabel} → {edgeSel.toLabel}</div>
                  <div style={{ color: "#8b93a0" }}>evidence: {edgeSel.evidence || "—"}</div>
                </>
              ) : (
                <span style={{ color: "#6d7580" }}>Click a relation to see its provenance (method, confidence, evidence).</span>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
