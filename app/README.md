# Resonance Sensus app (Tauri 2 + React)

## First run

```bash
npm install
npm run tauri dev        # requires Rust toolchain + Xcode CLT on macOS
```

## Notes

- **Icons:** `bundle.icon` is empty. Before bundling, add a source icon and run
  `npx tauri icon path/to/icon.png`. `tauri dev` works without icons.
- **P1 data flow:** the pipeline exports a graph snapshot (anchors, verses, seeded
  cross-reference edges) to `public/snapshot.json`; the app renders it directly.
  No server, no sidecar.
- **P2 data flow:** a local API sidecar takes over graph queries (Kuzu) and Ollama
  calls; the app talks to it over localhost with typed OpenAPI contracts. Citation
  constraint is enforced server-side.
- **Explorer:** Cytoscape.js. Edge styling encodes provenance (curated solid,
  computed dashed, inferred dotted) and confidence (opacity/width).
- **3D mesh (experimental):** toggle `3D` in the graph toolbar. Uses
  `3d-force-graph` + `three-spritetext`, lazy-loaded (three.js is only fetched
  when 3D is first opened). Same nodes/edges/provenance as the 2D view.
  Features: UnrealBloom glow, curved links with directional particle flow,
  orbit auto-rotation (`Orbit` toggle), persistent sprite labels (`Labels`
  toggle), `Re-layout` / `Fit` controls, hover tooltips, click-to-focus nodes
  and click-to-inspect links. Performance tuning: warmupTicks/cooldownTicks +
  d3AlphaDecay for fast settling, particles and label size adapt to graph size,
  link resolution reduced on dense graphs.
