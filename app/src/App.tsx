// Lectio P1 shell: Reader (parallel translations) + Context Graph Explorer
// over the static snapshot. P2 swaps loadSnapshot() for the sidecar API.
import { useEffect, useMemo, useState } from "react";
import CytoscapeComponent from "react-cytoscapejs";
import type { ElementDefinition } from "cytoscape";
import { loadSnapshot, type Anchor, type Edge, type Snapshot } from "./snapshot";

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

const panel: React.CSSProperties = {
  border: "1px solid #333842",
  borderRadius: 8,
  padding: "0.75rem 1rem",
  background: "#1b1e24",
  overflow: "auto",
};
const heading: React.CSSProperties = { margin: "0 0 0.5rem", fontSize: "0.95rem", color: "#cfd6e0" };
const verseBtn = (active: boolean): React.CSSProperties => ({
  display: "block",
  width: "100%",
  textAlign: "left",
  background: active ? "#2d3646" : "transparent",
  border: "none",
  color: active ? "#fff" : "#98a1ad",
  padding: "0.2rem 0.4rem",
  borderRadius: 4,
  cursor: "pointer",
  fontSize: "0.8rem",
});

export default function App() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [book, setBook] = useState("Matt");
  const [chapter, setChapter] = useState(1);
  const [selected, setSelected] = useState<string>("cf:Matt.1:23");
  const [showComments, setShowComments] = useState(true);

  useEffect(() => {
    loadSnapshot().then(setSnap).catch((e) => setError(String(e)));
  }, []);

  const chapterVerses = useMemo(() => {
    if (!snap) return [];
    return snap.anchors.filter((a) => a.book === book && a.chapter === chapter);
  }, [snap, book, chapter]);

  const readerRows = useMemo(() => {
    if (!snap) return [];
    return chapterVerses.map((a) => ({ anchor: a, verses: snap.versesByAnchor.get(a.id) ?? [] }));
  }, [snap, chapterVerses]);

  const selectedAnchor: Anchor | undefined = snap?.anchorsById.get(selected);

  const graphElements = useMemo<ElementDefinition[]>(() => {
    if (!snap || !selectedAnchor) return [];
    const a = selectedAnchor;
    const edges = (snap.edgesByAnchor.get(a.id) ?? [])
      .filter((e) => (showComments ? true : !["COMMENTS_ON", "WORK_QUOTES"].includes(e.type)))
      .sort((x, y) => y.provenance.confidence - x.provenance.confidence)
      .slice(0, MAX_NEIGHBORS);
    const els: ElementDefinition[] = [{ data: { id: a.id, label: `★ ${a.book} ${a.chapter}:${a.verse}`, kind: "center" } }];
    const seen = new Set<string>();
    for (const e of edges) {
      const other = e.src === a.id ? e.dst : e.src;
      if (!seen.has(other)) {
        seen.add(other);
        const isFrag = other.startsWith("catena.");
        const frag = snap.fragmentsById.get(other);
        const anchor = snap.anchorsById.get(other);
        const label = frag
          ? (frag.father ?? "?") + " ¶"
          : anchor
            ? `${anchor.book} ${anchor.chapter}:${anchor.verse}`
            : other.slice(0, 18);
        els.push({ data: { id: other, label, kind: isFrag ? "fragment" : "anchor" } });
      }
      els.push({
        data: {
          id: `${e.src}|${e.dst}|${e.type}`,
          source: a.id,
          target: other,
          color: EDGE_COLOR[e.type] ?? "#666",
          opacity: 0.25 + 0.75 * e.provenance.confidence,
          dashed: e.provenance.method !== "curated",
        },
      });
    }
    return els;
  }, [snap, selectedAnchor, showComments]);

  const stylesheet = useMemo(
    () => [
      { selector: "node", style: { label: "data(label)", color: "#cfd6e0", "font-size": "9px", "text-wrap": "wrap", "text-max-width": "90px" } },
      { selector: 'node[kind = "center"]', style: { shape: "star", "background-color": "#e8c977", width: 26, height: 26, "font-size": "11px" } },
      { selector: 'node[kind = "anchor"]', style: { shape: "ellipse", "background-color": "#3d74c9", width: 16, height: 16 } },
      { selector: 'node[kind = "fragment"]', style: { shape: "round-rectangle", "background-color": "#a3702c", width: 14, height: 10 } },
      { selector: "edge", style: { width: 1.4, "line-color": "data(color)", opacity: "data(opacity)", "target-arrow-shape": "triangle", "target-arrow-color": "data(color)", "curve-style": "bezier", "line-style": "solid" } },
      { selector: "edge[dashed = true]", style: { "line-style": "dashed" } },
    ],
    []
  );

  return (
    <div style={{ fontFamily: "system-ui", padding: "1rem", color: "#eee", background: "#14161a", minHeight: "100vh" }}>
      <header style={{ display: "flex", alignItems: "baseline", gap: "1rem", marginBottom: "0.75rem" }}>
        <h1 style={{ margin: 0, fontSize: "1.2rem" }}>Lectio</h1>
        <span style={{ color: "#8b93a0", fontSize: "0.8rem" }}>
          {snap ? `${snap.meta.counts.anchors.toLocaleString()} anchors · ${snap.meta.counts.edges.toLocaleString()} edges · ${snap.meta.translations.join(" / ")}` : "loading snapshot…"}
        </span>
      </header>
      {error && <p style={{ color: "#e06c75" }}>{error} — run `python -m lectio_pipeline.export_snapshot` first.</p>}
      {snap && (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(240px, 1fr) minmax(300px, 1.2fr) minmax(340px, 1.6fr)", gap: "0.75rem" }}>
          <section style={panel}>
            <div style={{ display: "flex", gap: "0.4rem", marginBottom: "0.5rem" }}>
              <select value={book} onChange={(e) => { setBook(e.target.value); setChapter(1); }} style={{ flex: 1, background: "#242a33", color: "#eee", border: "1px solid #333842", borderRadius: 4, padding: "0.25rem" }}>
                {snap.books.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
              <select value={chapter} onChange={(e) => setChapter(Number(e.target.value))} style={{ background: "#242a33", color: "#eee", border: "1px solid #333842", borderRadius: 4, padding: "0.25rem" }}>
                {[...new Set(snap.anchors.filter((a) => a.book === book).map((a) => a.chapter))].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            {chapterVerses.map((a) => (
              <button key={a.id} style={verseBtn(a.id === selected)} onClick={() => setSelected(a.id)}>
                {a.chapter}:{a.verse}
              </button>
            ))}
          </section>

          <section style={panel}>
            <h2 style={heading}>{selectedAnchor ? `${selectedAnchor.book} ${selectedAnchor.chapter}:${selectedAnchor.verse}` : "Reader"}</h2>
            {selectedAnchor && (snap.versesByAnchor.get(selectedAnchor.id) ?? []).map((v) => (
              <div key={v.id} style={{ marginBottom: "0.6rem" }}>
                <div style={{ fontSize: "0.68rem", color: "#8b93a0", textTransform: "uppercase", letterSpacing: "0.06em" }}>{TRANSLATION_LABEL[v.translation] ?? v.translation}</div>
                <div style={{ fontSize: "0.85rem", lineHeight: 1.45 }}>{v.text}</div>
              </div>
            ))}
            {(snap.fragmentsByAnchor.get(selected) ?? []).slice(0, 5).map((f) => (
              <details key={f.id} style={{ marginTop: "0.5rem", fontSize: "0.78rem", color: "#b9c1cc" }}>
                <summary style={{ cursor: "pointer", color: "#d9a441" }}>{f.label}</summary>
                <p style={{ lineHeight: 1.5 }}>{f.text}</p>
              </details>
            ))}
          </section>

          <section style={{ ...panel, display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "1rem", marginBottom: "0.4rem" }}>
              <h2 style={{ ...heading, margin: 0 }}>Context graph</h2>
              <label style={{ fontSize: "0.75rem", color: "#98a1ad", display: "flex", gap: "0.3rem", alignItems: "center" }}>
                <input type="checkbox" checked={showComments} onChange={(e) => setShowComments(e.target.checked)} /> patristic commentary
              </label>
            </div>
            <CytoscapeComponent
              elements={graphElements}
              stylesheet={stylesheet as never}
              style={{ flex: 1, minHeight: 420, background: "#171a1f", borderRadius: 6 }}
              layout={{ name: "concentric", concentric: (n: { data: (k: string) => unknown }) => (n.data("kind") === "center" ? 3 : n.data("kind") === "fragment" ? 1 : 2), levelWidth: () => 3, animate: false } as never}
              cy={(cy) => { cy.removeListener("tap"); cy.on("tap", "node", (evt) => { const id = String(evt.target.id()); if (id.startsWith("cf:")) setSelected(id); }); }}
            />
            <p style={{ fontSize: "0.68rem", color: "#6d7580", margin: "0.4rem 0 0" }}>
              Click an anchor node to navigate. Edge style encodes provenance: solid = curated, dashed = computed/inferred; opacity scales with confidence.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
