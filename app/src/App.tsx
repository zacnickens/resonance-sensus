// Lectio shell — P1 placeholder.
// P1 wiring: pipeline exports a graph snapshot (Anchors + seeded CROSS_REFERENCES
// edges + Verse text for drb/vulg) to app/public/snapshot.json; the Reader renders
// verses, the Explorer renders the ego-network of the selected anchor via Cytoscape.
// No server is needed for P1. The local API sidecar (graph queries + Ollama) lands
// in P2 — see ../decisions/0001-foundation.md.

const panel: React.CSSProperties = {
  border: "1px solid #444",
  borderRadius: 8,
  padding: "1rem",
  minHeight: "40vh",
};

export default function App() {
  return (
    <div style={{ fontFamily: "system-ui", padding: "1.5rem", color: "#eee", background: "#16181d", minHeight: "100vh" }}>
      <h1 style={{ marginTop: 0 }}>Lectio</h1>
      <p style={{ color: "#999" }}>
        Local-first Catholic Bible study. Reader · Context Graph Explorer · Ask (P2).
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
        <section style={panel}>
          <h2>Reader</h2>
          <p>Parallel panes: Douay-Rheims · Vulgate · LXX · Greek NT.</p>
        </section>
        <section style={panel}>
          <h2>Context Graph Explorer</h2>
          <p>Ego-network per verse, provenance filters: curated · computed · inferred.</p>
        </section>
      </div>
    </div>
  );
}
