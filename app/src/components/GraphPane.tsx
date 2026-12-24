import { Component, lazy, Suspense, useMemo, useRef, useState, type ReactNode } from "react";
import type { ElementDefinition } from "cytoscape";
import {
  ArrowUpRight,
  Box,
  Compass,
  Info,
  Maximize2,
  Network,
  Plus,
  RotateCcw,
  Table2,
  Tag,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  EDGE_TYPE_REGISTRY,
  edgeColor,
  edgeLabel,
  formatAnchorRef,
  UNDIRECTED_EDGE_TYPES,
} from "../data/canon";
import type { Edge, Fragment, Snapshot } from "../data/snapshot";
import { Graph2D, type Graph2DHandle, type LabelMode, type LayoutName } from "./Graph2D";
import type { Graph3DHandle, MeshLink, MeshNode } from "../Graph3D";
import { RelationsTable, type RelationRow } from "./RelationsTable";

const Graph3D = lazy(() => import("../Graph3D"));

class Graph3DErrorBoundary extends Component<
  { children: ReactNode; onReset: () => void },
  { error: string | null }
> {
  state: { error: string | null } = { error: null };

  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) };
  }

  componentDidCatch(e: unknown) {
    console.error("Graph3D crashed:", e);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="graph-box graph-loading" style={{ flexDirection: "column", gap: 10 }}>
          <span>3D view unavailable: {this.state.error}</span>
          <button
            type="button"
            className="ctrl-btn"
            onClick={() => {
              this.setState({ error: null });
              this.props.onReset();
            }}
          >
            Back to 2D
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export type EdgeDetail = {
  type: string;
  method: string;
  confidence: number;
  evidence: string;
  source: string;
  fromLabel: string;
  toLabel: string;
  fromId: string;
  toId: string;
  count: number;
};

type Inspect =
  | { kind: "edge"; detail: EdgeDetail }
  | { kind: "fragment"; fragment: Fragment };

type GraphMode = "2d" | "3d" | "list";

const MAX_NODES = 64;
const METHODS = ["curated", "computed", "inferred"] as const;

type Props = {
  snap: Snapshot;
  selected: string;
  expanded: string[];
  isDark: boolean;
  onNavigate: (id: string) => void;
  onExpand: (id: string) => void;
  onRemoveExpanded: (id: string) => void;
  onClearExpanded: () => void;
};

export function GraphPane({
  snap,
  selected,
  expanded,
  isDark,
  onNavigate,
  onExpand,
  onRemoveExpanded,
  onClearExpanded,
}: Props) {
  const [mode, setMode] = useState<GraphMode>("2d");
  const [layoutName, setLayoutName] = useState<LayoutName>("fcose");
  const [labelMode, setLabelMode] = useState<LabelMode>("auto");
  const [show3dLabels, setShow3dLabels] = useState(true);
  const [orbit3d, setOrbit3d] = useState(true);
  const [maxRelations, setMaxRelations] = useState(24);
  const [minConfidence, setMinConfidence] = useState(0);
  const [hiddenTypes, setHiddenTypes] = useState<Set<string>>(new Set());
  const [hiddenMethods, setHiddenMethods] = useState<Set<string>>(new Set());
  const [inspect, setInspect] = useState<Inspect | null>(null);
  const [legendOpen, setLegendOpen] = useState(false);

  const graph2dRef = useRef<Graph2DHandle | null>(null);
  const graph3dRef = useRef<Graph3DHandle | null>(null);

  // Dynamic P3-ready list of edge types present in the snapshot
  const visibleEdgeTypeMeta = useMemo(() => {
    const present = new Set(snap.availableEdgeTypes);
    const known = EDGE_TYPE_REGISTRY.filter((m) => present.has(m.type));
    const extras = [...present]
      .filter((t) => !EDGE_TYPE_REGISTRY.some((m) => m.type === t))
      .map((t) => ({
        type: t,
        label: edgeLabel(t),
        short: edgeLabel(t, true),
      }));
    return [...known, ...extras];
  }, [snap.availableEdgeTypes]);

  const expandedSet = useMemo(() => new Set(expanded), [expanded]);

  const graph = useMemo(() => {
    const empty = {
      elements: [] as ElementDefinition[],
      byId: new Map<string, EdgeDetail>(),
      rows: [] as RelationRow[],
      nNodes: 0,
      nEdges: 0,
      totalMatched: 0,
    };
    const focusId = selected;
    const focusAnchor = snap.anchorsById.get(focusId);
    const focusFrag = snap.fragmentsById.get(focusId);
    if (!focusAnchor && !focusFrag) return empty;

    const labelOf = (id: string, compact = true): string => {
      const frag = snap.fragmentsById.get(id);
      if (frag) {
        if (compact && frag.father) return `${frag.father} ¶`;
        return frag.label.length > 40 ? frag.label.slice(0, 38) + "…" : frag.label;
      }
      const anchor = snap.anchorsById.get(id);
      return anchor ? formatAnchorRef(anchor, compact) : id.slice(0, 20);
    };

    const previewOf = (id: string): string => {
      if (id.startsWith("cf:")) {
        const drb = (snap.versesByAnchor.get(id) ?? []).find((v) => v.translation === "drb");
        return drb ? drb.text.slice(0, 120) : "";
      }
      const frag = snap.fragmentsById.get(id);
      return frag ? frag.text.slice(0, 120) : "";
    };

    const seeds = focusAnchor
      ? [focusId, ...expanded.filter((id) => id !== focusId && snap.anchorsById.has(id))]
      : [focusId];
    const raw: Edge[] = [];
    for (const sid of seeds) {
      for (const e of snap.edgesByNode.get(sid) ?? []) raw.push(e);
    }

    const filtered = raw
      .filter((e) => !hiddenTypes.has(e.type))
      .filter((e) => !hiddenMethods.has(e.provenance.method))
      .filter((e) => e.provenance.confidence >= minConfidence)
      .sort((x, y) => y.provenance.confidence - x.provenance.confidence);

    const byPair = new Map<string, { e: Edge; count: number }>();
    for (const e of filtered) {
      const pair = UNDIRECTED_EDGE_TYPES.has(e.type)
        ? [e.src, e.dst].sort().join("|")
        : `${e.src}|${e.dst}`;
      const key = `${pair}|${e.type}`;
      const cur = byPair.get(key);
      if (cur) cur.count += 1;
      else byPair.set(key, { e, count: 1 });
    }

    const centerLabel = focusAnchor
      ? `★ ${formatAnchorRef(focusAnchor, true)}`
      : `★ ${focusFrag!.label.slice(0, 34)}`;
    const elements: ElementDefinition[] = [{ data: { id: focusId, label: centerLabel, kind: "center" } }];
    const nodeIds = new Set<string>([focusId]);
    const byId = new Map<string, EdgeDetail>();
    const rows: RelationRow[] = [];

    let i = 0;
    for (const { e, count } of byPair.values()) {
      if (i >= maxRelations) break;
      let complete = true;
      for (const nid of [e.src, e.dst]) {
        if (nodeIds.has(nid)) continue;
        if (nodeIds.size >= MAX_NODES) {
          complete = false;
          break;
        }
        nodeIds.add(nid);
        const kind = nid.startsWith("cf:")
          ? expandedSet.has(nid)
            ? "expanded"
            : "anchor"
          : "fragment";
        elements.push({ data: { id: nid, label: labelOf(nid, true), kind } });
      }
      if (!complete) continue;

      const eid = `e${i}`;
      const detail: EdgeDetail = {
        type: e.type,
        method: e.provenance.method,
        confidence: e.provenance.confidence,
        evidence: e.provenance.evidence,
        source: e.provenance.source,
        fromLabel: labelOf(e.src, false),
        toLabel: labelOf(e.dst, false),
        fromId: e.src,
        toId: e.dst,
        count,
      };
      byId.set(eid, detail);

      const otherId = e.src === focusId ? e.dst : e.dst === focusId ? e.src : e.dst;
      rows.push({
        ...detail,
        id: eid,
        otherId,
        otherLabel: labelOf(otherId, false),
        preview: previewOf(otherId),
        isAnchor: otherId.startsWith("cf:"),
      });

      elements.push({
        data: {
          id: eid,
          source: e.src,
          target: e.dst,
          type: e.type,
          color: edgeColor(e.type, isDark),
          opacity: 0.3 + 0.7 * e.provenance.confidence,
          width: 1 + 1.6 * e.provenance.confidence,
          method: e.provenance.method,
        },
      });
      i += 1;
    }

    return { elements, byId, rows, nNodes: nodeIds.size, nEdges: i, totalMatched: byPair.size };
  }, [snap, selected, expanded, expandedSet, hiddenTypes, hiddenMethods, minConfidence, maxRelations, isDark]);

  const mesh = useMemo(() => {
    const nodes: MeshNode[] = [];
    const links: MeshLink[] = [];
    for (const el of graph.elements) {
      const d = el.data as unknown as Record<string, unknown>;
      if (d.source === undefined) {
        nodes.push({
          id: String(d.id),
          label: String(d.label),
          kind: (d.kind as MeshNode["kind"]) ?? "anchor",
        });
      } else {
        links.push({
          id: String(d.id),
          source: String(d.source),
          target: String(d.target),
          type: String(d.type),
          color: String(d.color),
          opacity: Number(d.opacity),
          width: Number(d.width),
          method: String(d.method),
        });
      }
    }
    return { nodes, links };
  }, [graph.elements]);

  const toggleType = (type: string) => {
    setHiddenTypes((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  };

  const toggleMethod = (m: string) => {
    setHiddenMethods((prev) => {
      const next = new Set(prev);
      if (next.has(m)) next.delete(m);
      else next.add(m);
      return next;
    });
  };

  const on3dNodeClick = (id: string) => {
    if (id.startsWith("cf:")) {
      onNavigate(id);
      return;
    }
    const frag = snap.fragmentsById.get(id);
    if (frag) setInspect({ kind: "fragment", fragment: frag });
  };

  const on3dLinkClick = (eid: string) => {
    const d = graph.byId.get(eid);
    if (d) setInspect({ kind: "edge", detail: d });
  };

  const cycle2dLabels = () => {
    setLabelMode((cur) => (cur === "auto" ? "all" : cur === "all" ? "focus" : "auto"));
  };

  return (
    <div className="graph-pane-body">
      {/* Compact toolbar */}
      <div className="graph-toolbar">
        <div className="segmented" role="tablist" aria-label="Graph view mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "2d"}
            className={`seg-btn${mode === "2d" ? " active" : ""}`}
            onClick={() => setMode("2d")}
          >
            <Network size={13} />
            <span>2D</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "3d"}
            className={`seg-btn${mode === "3d" ? " active" : ""}`}
            onClick={() => setMode("3d")}
          >
            <Box size={13} />
            <span>3D</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "list"}
            className={`seg-btn${mode === "list" ? " active" : ""}`}
            onClick={() => setMode("list")}
          >
            <Table2 size={13} />
            <span>Table</span>
          </button>
        </div>

        {mode === "2d" && (
          <>
            <span className="toolbar-sep" />
            <div className="btn-group">
              <button
                type="button"
                className="icon-btn"
                onClick={() => graph2dRef.current?.zoomBy(1.28)}
                title="Zoom in"
                aria-label="Zoom in"
              >
                <ZoomIn size={14} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => graph2dRef.current?.zoomBy(1 / 1.28)}
                title="Zoom out"
                aria-label="Zoom out"
              >
                <ZoomOut size={14} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => graph2dRef.current?.fit()}
                title="Fit graph"
                aria-label="Fit graph to view"
              >
                <Maximize2 size={14} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => graph2dRef.current?.resetLayout()}
                title="Re-run layout"
                aria-label="Re-run layout"
              >
                <RotateCcw size={14} />
              </button>
            </div>
            <button
              type="button"
              className={`ctrl-btn compact${labelMode !== "focus" ? " active" : ""}`}
              onClick={cycle2dLabels}
              title="Cycle 2D node labels (Auto / All / Focus+Hover)"
            >
              <Tag size={12} />
              <span>{labelMode === "auto" ? "Labels: Auto" : labelMode === "all" ? "Labels: All" : "Labels: Hover"}</span>
            </button>
            <select
              className="ctrl-select compact"
              value={layoutName}
              onChange={(e) => setLayoutName(e.target.value as LayoutName)}
              aria-label="2D graph layout"
            >
              <option value="fcose">Force</option>
              <option value="concentric">Radial</option>
              <option value="breadthfirst">Hierarchy</option>
              <option value="circle">Circle</option>
            </select>
          </>
        )}

        {mode === "3d" && (
          <>
            <span className="toolbar-sep" />
            <button
              type="button"
              className={`ctrl-btn compact${show3dLabels ? " active" : ""}`}
              onClick={() => setShow3dLabels((v) => !v)}
              aria-pressed={show3dLabels}
            >
              <Tag size={12} />
              <span>Labels</span>
            </button>
            <button
              type="button"
              className={`ctrl-btn compact${orbit3d ? " active" : ""}`}
              onClick={() => setOrbit3d((v) => !v)}
              aria-pressed={orbit3d}
            >
              <Compass size={12} />
              <span>Orbit</span>
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => graph3dRef.current?.reheat()}
              title="Re-layout 3D mesh"
              aria-label="Re-layout 3D mesh"
            >
              <RotateCcw size={14} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => graph3dRef.current?.zoomToFit()}
              title="Fit 3D view"
              aria-label="Fit 3D mesh"
            >
              <Maximize2 size={14} />
            </button>
          </>
        )}

        <div className="graph-toolbar-right">
          <span className="graph-stats-badge" title={`${graph.totalMatched} matching relations in graph`}>
            {graph.nNodes}n · {graph.nEdges}
            {graph.totalMatched > graph.nEdges ? `/${graph.totalMatched}` : ""}e
          </span>
          <button
            type="button"
            className={`icon-btn${legendOpen ? " active" : ""}`}
            onClick={() => setLegendOpen((v) => !v)}
            title="Provenance legend & interactions"
            aria-label="Toggle provenance legend"
            aria-expanded={legendOpen}
          >
            <Info size={14} />
          </button>
        </div>
      </div>

      {/* Filters bar: dynamic edge types + provenance methods + max + confidence */}
      <div className="graph-filters">
        <div className="chip-strip">
          {visibleEdgeTypeMeta.map((m) => (
            <button
              key={m.type}
              type="button"
              className={`chip${hiddenTypes.has(m.type) ? " off" : ""}`}
              onClick={() => toggleType(m.type)}
              aria-pressed={!hiddenTypes.has(m.type)}
            >
              <span className="chip-dot" style={{ background: edgeColor(m.type, isDark) }} />
              <span>{m.short}</span>
            </button>
          ))}
        </div>

        <div className="filter-metrics">
          <label className="conf" title="Maximum relations rendered (highest confidence first)">
            <span>max</span>
            <select
              className="ctrl-select compact"
              value={maxRelations}
              onChange={(e) => setMaxRelations(Number(e.target.value))}
            >
              <option value={12}>12</option>
              <option value={24}>24</option>
              <option value={48}>48</option>
              <option value={120}>120</option>
            </select>
          </label>
          <label className="conf" title="Minimum edge confidence">
            <span>conf</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={minConfidence}
              onChange={(e) => setMinConfidence(Number(e.target.value))}
            />
            <span className="mono">{Math.round(minConfidence * 100)}%</span>
          </label>
        </div>
      </div>

      {/* Provenance method pills + expanded anchor chips */}
      <div className="graph-subfilters">
        <div className="method-pills" role="group" aria-label="Filter by provenance method">
          {METHODS.map((m) => (
            <button
              key={m}
              type="button"
              className={`method-toggle ${m}${hiddenMethods.has(m) ? " off" : ""}`}
              onClick={() => toggleMethod(m)}
              aria-pressed={!hiddenMethods.has(m)}
              title={`Toggle ${m} edges (${m === "curated" ? "solid" : m === "computed" ? "dashed" : "dotted"})`}
            >
              <span className={`line-sample ${m}`} aria-hidden="true" />
              <span>{m}</span>
            </button>
          ))}
        </div>

        {expanded.length > 0 && (
          <div className="expanded-chips">
            {expanded.map((eid) => {
              const a = snap.anchorsById.get(eid);
              return (
                <span key={eid} className="expanded-chip">
                  <span>+ {a ? formatAnchorRef(a, true) : eid}</span>
                  <button
                    type="button"
                    onClick={() => onRemoveExpanded(eid)}
                    aria-label={`Remove expansion ${eid}`}
                  >
                    <X size={11} />
                  </button>
                </span>
              );
            })}
            <button type="button" className="link-action muted" onClick={onClearExpanded}>
              Clear
            </button>
          </div>
        )}
      </div>

      {legendOpen && (
        <div className="graph-legend-bar">
          <span><strong>Lines:</strong> solid = curated · dashed = computed · dotted = inferred (opacity = confidence)</span>
          <span><strong>2D:</strong> click focuses · Shift+click / dbl-click expands · click edge/amber node inspects</span>
        </div>
      )}

      {/* Main canvas or sortable table */}
      <div className="graph-stage">
        {mode === "list" ? (
          <RelationsTable
            rows={graph.rows}
            snap={snap}
            isDark={isDark}
            expanded={expanded}
            onNavigate={onNavigate}
            onExpand={onExpand}
            onInspectEdge={(detail) => setInspect({ kind: "edge", detail })}
          />
        ) : mode === "3d" ? (
          <Suspense fallback={<div className="graph-box graph-loading">Loading 3D engine…</div>}>
            <Graph3DErrorBoundary onReset={() => setMode("2d")}>
              <Graph3D
                ref={graph3dRef}
                nodes={mesh.nodes}
                links={mesh.links}
                onNodeClick={on3dNodeClick}
                onLinkClick={on3dLinkClick}
                showLabels={show3dLabels}
                autoOrbit={orbit3d}
                isDark={isDark}
              />
            </Graph3DErrorBoundary>
          </Suspense>
        ) : (
          <Graph2D
            ref={graph2dRef}
            elements={graph.elements}
            nNodes={graph.nNodes}
            byId={graph.byId}
            snap={snap}
            layoutName={layoutName}
            labelMode={labelMode}
            isDark={isDark}
            onNavigate={onNavigate}
            onExpand={onExpand}
            onInspectEdge={(detail) => setInspect({ kind: "edge", detail })}
            onInspectFragment={(fid) => {
              const frag = snap.fragmentsById.get(fid);
              if (frag) setInspect({ kind: "fragment", fragment: frag });
            }}
            onClearInspect={() => setInspect(null)}
          />
        )}

        {mode !== "list" && graph.nEdges === 0 && (
          <div className="graph-empty">No relations match the current filters.</div>
        )}
      </div>

      {/* Docked provenance & fragment inspector */}
      <div className={`inspector-sheet${inspect ? " open" : ""}`}>
        {inspect?.kind === "edge" ? (
          <>
            <div className="inspector-row1">
              <span className="etype" style={{ color: edgeColor(inspect.detail.type, isDark) }}>
                {edgeLabel(inspect.detail.type)}
              </span>
              <span className={`method ${inspect.detail.method}`}>{inspect.detail.method}</span>
              <span className="conf-meter" aria-hidden="true">
                <span style={{ width: `${Math.round(inspect.detail.confidence * 100)}%` }} />
              </span>
              <span className="mono">{Math.round(inspect.detail.confidence * 100)}%</span>
              <span className="inspector-meta">source: {inspect.detail.source}</span>
              {inspect.detail.count > 1 && <span className="inspector-meta">×{inspect.detail.count} merged</span>}
              <button
                type="button"
                className="mini-icon-btn inspector-close"
                onClick={() => setInspect(null)}
                aria-label="Close inspector"
              >
                <X size={13} />
              </button>
            </div>
            <div className="inspector-endpoints">
              <button type="button" className="endpoint-link" onClick={() => onNavigate(inspect.detail.fromId)}>
                {inspect.detail.fromLabel}
              </button>
              <span aria-hidden="true"> → </span>
              <button type="button" className="endpoint-link" onClick={() => onNavigate(inspect.detail.toId)}>
                {inspect.detail.toLabel}
              </button>
              {inspect.detail.toId.startsWith("cf:") && inspect.detail.toId !== selected && (
                <button
                  type="button"
                  className="link-action"
                  onClick={() => onExpand(inspect.detail.toId)}
                >
                  <Plus size={12} /> Expand
                </button>
              )}
            </div>
            <div className="inspector-evidence">evidence: {inspect.detail.evidence || "—"}</div>
          </>
        ) : inspect?.kind === "fragment" ? (
          <>
            <div className="inspector-row1">
              <span className="etype amber">{inspect.fragment.label}</span>
              <span className="inspector-meta">
                {snap.worksById.get(inspect.fragment.work)?.short ?? inspect.fragment.work}
              </span>
              <button
                type="button"
                className="link-action inspector-open-btn"
                onClick={() => onNavigate(inspect.fragment.id)}
              >
                <span>Open in Reader</span>
                <ArrowUpRight size={13} />
              </button>
              <button
                type="button"
                className="mini-icon-btn"
                onClick={() => setInspect(null)}
                aria-label="Close inspector"
              >
                <X size={13} />
              </button>
            </div>
            <div className="inspector-frag-text">{inspect.fragment.text}</div>
          </>
        ) : (
          <div className="inspector-placeholder">
            Select a relation edge for provenance, or an amber fragment node to read its commentary.
          </div>
        )}
      </div>
    </div>
  );
}
