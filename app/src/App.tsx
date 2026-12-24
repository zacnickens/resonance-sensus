// Resonance Sensus P1 shell: Reader (parallel translations + library works)
// + Context Graph Explorer over the static snapshot.
// P2 swaps loadSnapshot() for the sidecar API.
import { Component, lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import cytoscape from "cytoscape";
import fcose from "cytoscape-fcose";
import CytoscapeComponent from "react-cytoscapejs";
import type { Core, ElementDefinition, EventObject } from "cytoscape";
import { fragmentGroup, loadSnapshot, type Edge, type Fragment, type Snapshot } from "./snapshot";
import type { Graph3DHandle, MeshLink, MeshNode } from "./Graph3D";

// three.js is heavy: only load the 3D mesh engine when the user switches to 3D.
const Graph3D = lazy(() => import("./Graph3D"));

// If the 3D engine throws (e.g. WebGL context unavailable/lost), keep the app
// alive and fall back to 2D instead of white-screening.
class Graph3DErrorBoundary extends Component<{ children: ReactNode; onReset: () => void }, { error: string | null }> {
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
        <div className="graph-box graph-loading" style={{ flexDirection: "column", gap: 8 }}>
          <span>3D view unavailable: {this.state.error}</span>
          <button className="ctrl-btn" onClick={() => { this.setState({ error: null }); this.props.onReset(); }}>
            Back to 2D
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

cytoscape.use(fcose);

// Local AI sidecar (see pipeline/sensus_pipeline/sidecar.py)
const API_BASE = "http://localhost:8765";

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

const EDGE_TYPES = [
  { type: "CROSS_REFERENCES", label: "Cross-reference" },
  { type: "COMMENTS_ON", label: "Commentary" },
  { type: "WORK_QUOTES", label: "Patristic citation" },
] as const;

// Edges whose direction carries no meaning when deduplicating (a↔b == b↔a).
const UNDIRECTED = new Set(["CROSS_REFERENCES", "PARALLEL", "ALLUDES_TO"]);

const MAX_NODES = 60;
const MAX_EXPANDED = 6;

type LayoutName = "fcose" | "concentric" | "breadthfirst" | "circle";

const GRAPH_LAYOUT = {
  name: "fcose",
  animate: true,
  animationDuration: 450,
  fit: true,
  padding: 48,
  nodeRepulsion: 12000,
  idealEdgeLength: 140,
  edgeElasticity: 0.45,
  gravity: 0.25,
  numIter: 2500,
  // Incremental: start from current positions so refocusing feels continuous.
  randomize: false,
};

function layoutOptions(name: LayoutName): Record<string, unknown> {
  if (name === "fcose") return GRAPH_LAYOUT;
  if (name === "concentric") return { name, animate: true, animationDuration: 450, fit: true, padding: 48, levelWidth: () => 2 };
  return { name, animate: true, animationDuration: 450, fit: true, padding: 48 };
}

const STYLESHEET = [
  {
    selector: "node",
    style: {
      label: "data(label)",
      color: "#d4dae2",
      "font-size": "10px",
      "text-wrap": "wrap",
      "text-max-width": "110px",
      // Label plate keeps text legible over crossing edges.
      "text-background-color": "#101216",
      "text-background-opacity": 0.85,
      "text-background-padding": "3px",
      "text-background-shape": "roundrectangle",
    },
  },
  {
    selector: 'node[kind = "center"]',
    style: {
      shape: "star",
      "background-color": "#e8c977",
      width: 34,
      height: 34,
      "font-size": "12px",
      "font-weight": 700,
      color: "#f4e3b2",
      "border-width": 2,
      "border-color": "#8a6d2f",
    },
  },
  { selector: 'node[kind = "anchor"]', style: { shape: "ellipse", "background-color": "#3d74c9", width: 18, height: 18, "border-width": 1, "border-color": "#1b1e24" } },
  { selector: 'node[kind = "fragment"]', style: { shape: "round-rectangle", "background-color": "#a3702c", width: 16, height: 11, "border-width": 1, "border-color": "#1b1e24" } },
  { selector: "node.hover", style: { "border-width": 3, "border-color": "#e8c977" } },
  { selector: "node:selected", style: { "border-width": 3, "border-color": "#ffffff" } },
  { selector: "edge", style: { width: "data(width)", "line-color": "data(color)", opacity: "data(opacity)", "target-arrow-shape": "triangle", "target-arrow-color": "data(color)", "curve-style": "bezier", "line-style": "solid", "arrow-scale": 0.7 } },
  // Method encoding: curated = solid, computed = dashed, inferred = dotted.
  { selector: 'edge[method = "computed"]', style: { "line-style": "dashed" } },
  { selector: 'edge[method = "inferred"]', style: { "line-style": "dotted" } },
  { selector: "edge.hover", style: { opacity: 1, width: 3 } },
  { selector: "edge:selected", style: { width: 3, label: "data(type)", "font-size": "8px", color: "#e8c977", "text-background-color": "#101216", "text-background-opacity": 0.9, "text-background-padding": "3px" } },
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

type Inspect =
  | { kind: "edge"; detail: EdgeDetail }
  | { kind: "fragment"; fragment: Fragment };

type Tooltip = { x: number; y: number; text: string };

type HistoryEntry = {
  id: string;
  sourceKind: "bible" | "work";
  workId: string | null;
  group: string | null;
};

type AskCitation = {
  n: number;
  id: string;
  anchor: string | null;
  kind: "verse" | "fragment";
  label: string;
  text: string;
};

type AskResult = {
  answer: string;
  citations: AskCitation[];
  invalid_citations: number[];
  model: string;
  context_entries: number;
};

function AnswerText({ answer, citations, onCite }: { answer: string; citations: AskCitation[]; onCite: (id: string) => void }) {
  const byN = new Map(citations.map((c) => [c.n, c]));
  return (
    <>
      {answer.split(/(\[\d+\])/g).map((part, i) => {
        const m = /^\[(\d+)\]$/.exec(part);
        if (!m) return <span key={i}>{part}</span>;
        const c = byN.get(Number(m[1]));
        if (!c) return <span key={i} className="cite-invalid">[{m[1]}]</span>;
        const target = c.anchor;
        return (
          <button key={i} className="cite-ref" title={c.label} disabled={!target} onClick={() => target && onCite(target)}>
            [{c.n}]
          </button>
        );
      })}
    </>
  );
}

export default function App() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sourceKind, setSourceKind] = useState<"bible" | "work">("bible");
  const [workId, setWorkId] = useState<string | null>(null);
  const [workGroup, setWorkGroup] = useState<string | null>(null);
  const [book, setBook] = useState("Matt");
  const [chapter, setChapter] = useState(1);
  const [selected, setSelected] = useState<string>("cf:Matt.1:23");
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [hiddenTypes, setHiddenTypes] = useState<Set<string>>(new Set());
  const [minConfidence, setMinConfidence] = useState(0);
  const [layoutName, setLayoutName] = useState<LayoutName>("fcose");
  const [translation, setTranslation] = useState("drb");
  const [inspect, setInspect] = useState<Inspect | null>(null);
  const [tooltip, setTooltip] = useState<Tooltip | null>(null);
  const [view3d, setView3d] = useState(false);
  const [show3dLabels, setShow3dLabels] = useState(true);
  const [orbit3d, setOrbit3d] = useState(true);
  const [maxRelations, setMaxRelations] = useState(24);
  const graph3dRef = useRef<Graph3DHandle | null>(null);
  const [paneMode, setPaneMode] = useState<"read" | "ask">("read");
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);
  const [askResult, setAskResult] = useState<AskResult | null>(null);
  const [sidecarOk, setSidecarOk] = useState<boolean | null>(null);
  const cyRef = useRef<Core | null>(null);
  const lastBibleRef = useRef<string>("cf:Matt.1:23");

  const refresh = () => {
    loadSnapshot()
      .then((s) => { setSnap(s); setError(null); })
      .catch((e) => setError(String(e)));
  };

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Poll the local AI sidecar's health (cheap localhost GET).
  useEffect(() => {
    let alive = true;
    const check = () => {
      fetch(API_BASE + "/api/health")
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((d) => { if (alive) setSidecarOk(!!d.ok); })
        .catch(() => { if (alive) setSidecarOk(false); });
    };
    check();
    const timer = window.setInterval(check, 15000);
    return () => { alive = false; window.clearInterval(timer); };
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

  const activeWork = sourceKind === "work" && workId ? snap?.works.find((w) => w.id === workId) ?? null : null;
  const workFragments = activeWork ? snap?.fragmentsByWork.get(activeWork.id) ?? [] : [];
  const workGroups = useMemo(() => [...new Set(workFragments.map(fragmentGroup))], [workFragments]);
  const activeGroup = workGroup ?? workGroups[0] ?? null;
  const groupFragments = useMemo(
    () => workFragments.filter((f) => fragmentGroup(f) === activeGroup),
    [workFragments, activeGroup]
  );

  const selectedAnchor = sourceKind === "bible" ? snap?.anchorsById.get(selected) : undefined;

  const graph = useMemo(() => {
    const empty = { elements: [] as ElementDefinition[], byId: new Map<string, EdgeDetail>(), nNodes: 0, nEdges: 0 };
    if (!snap) return empty;
    const focusId = selected;
    const focusAnchor = snap.anchorsById.get(focusId);
    const focusFrag = snap.fragmentsById.get(focusId);
    if (!focusAnchor && !focusFrag) return empty;

    const label = (id: string): string => {
      const frag = snap.fragmentsById.get(id);
      if (frag) return frag.father ? `${frag.father} ¶` : (frag.label.length > 38 ? frag.label.slice(0, 36) + "…" : frag.label);
      const anchor = snap.anchorsById.get(id);
      return anchor ? `${anchor.book} ${anchor.chapter}:${anchor.verse}` : id.slice(0, 18);
    };

    // Seeds: the focused node plus any anchors expanded in place.
    const seeds = focusAnchor
      ? [focusId, ...expanded.filter((id) => id !== focusId && snap.anchorsById.has(id))]
      : [focusId];
    const raw: Edge[] = [];
    for (const sid of seeds) for (const e of snap.edgesByNode.get(sid) ?? []) raw.push(e);

    const filtered = raw
      .filter((e) => !hiddenTypes.has(e.type))
      .filter((e) => e.provenance.confidence >= minConfidence)
      .sort((x, y) => y.provenance.confidence - x.provenance.confidence);

    // Aggregate duplicate relations (e.g. the xref stored in both directions),
    // keeping the highest-confidence provenance.
    const byPair = new Map<string, { e: Edge; count: number }>();
    for (const e of filtered) {
      const pair = UNDIRECTED.has(e.type) ? [e.src, e.dst].sort().join("|") : `${e.src}|${e.dst}`;
      const key = `${pair}|${e.type}`;
      const cur = byPair.get(key);
      if (cur) cur.count += 1;
      else byPair.set(key, { e, count: 1 });
    }

    const centerLabel = focusAnchor
      ? `★ ${focusAnchor.book} ${focusAnchor.chapter}:${focusAnchor.verse}`
      : `★ ${focusFrag!.label}`;
    const elements: ElementDefinition[] = [{ data: { id: focusId, label: centerLabel, kind: "center" } }];
    const nodeIds = new Set<string>([focusId]);
    const byId = new Map<string, EdgeDetail>();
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
        elements.push({ data: { id: nid, label: label(nid), kind: nid.startsWith("cf:") ? "anchor" : "fragment" } });
      }
      if (!complete) continue;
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
          source: e.src,
          target: e.dst,
          type: e.type,
          color: EDGE_COLOR[e.type] ?? "#666",
          opacity: 0.25 + 0.75 * e.provenance.confidence,
          width: 1 + 1.6 * e.provenance.confidence,
          method: e.provenance.method,
        },
      });
      i += 1;
    }
    return { elements, byId, nNodes: nodeIds.size, nEdges: i };
  }, [snap, selected, expanded, hiddenTypes, minConfidence, maxRelations]);

  // 3D mesh projection of the same elements (experimental 3D topological mesh view).
  const mesh = useMemo(() => {
    const nodes: MeshNode[] = [];
    const links: MeshLink[] = [];
    for (const el of graph.elements) {
      const d = el.data as unknown as Record<string, unknown>;
      if (d.source === undefined) {
        nodes.push({ id: String(d.id), label: String(d.label), kind: (d.kind as MeshNode["kind"]) ?? "anchor" });
      } else {
        links.push({
          id: String(d.id), source: String(d.source), target: String(d.target),
          type: String(d.type), color: String(d.color),
          opacity: Number(d.opacity), width: Number(d.width), method: String(d.method),
        });
      }
    }
    return { nodes, links };
  }, [graph]);

  // Latest values for event handlers (Cytoscape handlers are bound once).
  const graphRef = useRef(graph);
  graphRef.current = graph;
  const snapRef = useRef(snap);
  snapRef.current = snap;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const sourceRef = useRef(sourceKind);
  sourceRef.current = sourceKind;
  const workIdRef = useRef(workId);
  workIdRef.current = workId;
  const groupRef = useRef(workGroup);
  groupRef.current = workGroup;
  const bookRef = useRef(book);
  bookRef.current = book;
  const chapterRef = useRef(chapter);
  chapterRef.current = chapter;
  const clickTimer = useRef<number | null>(null);

  useEffect(() => {
    if (sourceKind === "bible") lastBibleRef.current = selected;
  }, [selected, sourceKind]);

  const pushHistory = () =>
    setHistory((h) => [...h, {
      id: selectedRef.current,
      sourceKind: sourceRef.current,
      workId: workIdRef.current,
      group: groupRef.current,
    }]);

  /** Focus any node: a canon anchor (cf:) or a work fragment. */
  const navigate = (id: string) => {
    const cur = selectedRef.current;
    if (id === cur) return;
    const snap0 = snapRef.current;
    if (!snap0) return;
    if (id.startsWith("cf:")) {
      const anchor = snap0.anchorsById.get(id);
      if (!anchor) return;
      pushHistory();
      setInspect(null);
      setExpanded([]);
      if (sourceRef.current !== "bible") {
        setSourceKind("bible");
        setWorkId(null);
        setWorkGroup(null);
      }
      setSelected(id);
      if (anchor.book !== bookRef.current || anchor.chapter !== chapterRef.current) {
        setBook(anchor.book);
        setChapter(anchor.chapter);
      }
    } else {
      const frag = snap0.fragmentsById.get(id);
      if (!frag) return;
      pushHistory();
      setInspect(null);
      setExpanded([]);
      if (sourceRef.current !== "work" || workIdRef.current !== frag.work) {
        setSourceKind("work");
        setWorkId(frag.work);
      }
      setWorkGroup(fragmentGroup(frag));
      setSelected(id);
    }
  };

  const openBible = () => {
    if (sourceRef.current === "bible") return;
    pushHistory();
    setSourceKind("bible");
    setWorkId(null);
    setWorkGroup(null);
    setInspect(null);
    setExpanded([]);
    const id = lastBibleRef.current;
    setSelected(id);
    const a = snapRef.current?.anchorsById.get(id);
    if (a) {
      setBook(a.book);
      setChapter(a.chapter);
    }
  };

  const openWork = (wid: string) => {
    if (sourceRef.current === "work" && workIdRef.current === wid) return;
    const frags = snapRef.current?.fragmentsByWork.get(wid) ?? [];
    if (!frags.length) return;
    pushHistory();
    setSourceKind("work");
    setWorkId(wid);
    setWorkGroup(fragmentGroup(frags[0]));
    setSelected(frags[0].id);
    setInspect(null);
    setExpanded([]);
  };

  const goBack = () => {
    if (!history.length) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setSourceKind(prev.sourceKind);
    setWorkId(prev.workId);
    setWorkGroup(prev.group);
    setSelected(prev.id);
    setInspect(null);
    setExpanded([]);
    if (prev.sourceKind === "bible") {
      const a = snapRef.current?.anchorsById.get(prev.id);
      if (a) {
        setBook(a.book);
        setChapter(a.chapter);
      }
    }
  };

  const expandNode = (id: string) => {
    if (!id.startsWith("cf:") || id === selectedRef.current) return;
    if (!snapRef.current?.anchorsById.has(id)) return;
    setExpanded((prev) => (prev.includes(id) || prev.length >= MAX_EXPANDED ? prev : [...prev, id]));
  };

  // ←/→ step through verses (or fragments) in canonical order.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const s = snapRef.current;
      if (!s) return;
      const delta = e.key === "ArrowRight" ? 1 : -1;
      if (sourceRef.current === "bible") {
        const idx = s.anchors.findIndex((a) => a.id === selectedRef.current);
        const next = s.anchors[idx + delta];
        if (next) navigate(next.id);
      } else if (workIdRef.current) {
        const frags = s.fragmentsByWork.get(workIdRef.current) ?? [];
        const idx = frags.findIndex((f) => f.id === selectedRef.current);
        const next = frags[idx + delta];
        if (next) navigate(next.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // navigate reads only refs/setState; binds once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-run the 2D layout whenever the graph or layout changes.
  // Guarded by view3d: while the 3D mesh is shown the Cytoscape component is
  // unmounted and destroyed, so cyRef would be a dead instance (calling
  // cy.layout() on it throws inside Cytoscape: "Cannot read properties of
  // null (reading 'isHeadless')" — the 3D node-click crash).
  useEffect(() => {
    if (view3d) {
      cyRef.current = null;
      return;
    }
    const cy = cyRef.current;
    if (!cy || graph.elements.length === 0) return;
    cy.layout(layoutOptions(layoutName) as never).run();
  }, [graph, layoutName, view3d]);

  const fitGraph = () => {
    cyRef.current?.fit(undefined, 40);
    graph3dRef.current?.zoomToFit();
  };
  const zoomBy = (factor: number) => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.zoom({ level: cy.zoom() * factor, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
  };
  const resetLayout = () => {
    const cy = cyRef.current;
    if (cy) cy.layout(layoutOptions(layoutName) as never).run();
    graph3dRef.current?.reheat();
  };

  // 3D mesh click handlers: same semantics as the 2D view.
  const on3dNodeClick = (id: string) => {
    if (id.startsWith("cf:")) {
      navigate(id);
      return;
    }
    const frag = snapRef.current?.fragmentsById.get(id);
    if (frag) setInspect({ kind: "fragment", fragment: frag });
  };
  const on3dLinkClick = (eid: string) => {
    const d = graphRef.current.byId.get(eid);
    if (d) setInspect({ kind: "edge", detail: d });
  };

  const toggleType = (type: string) => {
    setHiddenTypes((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  };

  const onCy = (cy: Core) => {
    cyRef.current = cy;
    cy.removeListener("tap");
    cy.removeListener("dbltap");
    cy.removeListener("mouseover");
    cy.removeListener("mouseout");

    cy.on("tap", "node", (evt: EventObject) => {
      const id = String(evt.target.id());
      const oe = (evt as unknown as { originalEvent?: MouseEvent }).originalEvent;
      if (!id.startsWith("cf:")) {
        const frag = snapRef.current?.fragmentsById.get(id);
        if (frag) setInspect({ kind: "fragment", fragment: frag });
        return;
      }
      if (oe && oe.altKey) {
        expandNode(id);
        return;
      }
      if (clickTimer.current !== null) {
        window.clearTimeout(clickTimer.current);
        clickTimer.current = null;
        return; // second tap of a double-click: wait for the dbltap to expand
      }
      clickTimer.current = window.setTimeout(() => {
        clickTimer.current = null;
        navigate(id);
      }, 280);
    });

    cy.on("dbltap", "node", (evt: EventObject) => {
      if (clickTimer.current !== null) {
        window.clearTimeout(clickTimer.current);
        clickTimer.current = null;
      }
      expandNode(String(evt.target.id()));
    });

    cy.on("tap", "edge", (evt: EventObject) => {
      const d = graphRef.current.byId.get(String(evt.target.id()));
      if (d) setInspect({ kind: "edge", detail: d });
    });

    cy.on("tap", (evt: EventObject) => {
      if (evt.target === cy) {
        setInspect(null);
        cy.edges().unselect();
        cy.nodes().unselect();
      }
    });

    cy.on("mouseover", "node", (evt: EventObject) => {
      evt.target.addClass("hover");
      cy.container()?.style.setProperty("cursor", "pointer");
      const id = String(evt.target.id());
      const a = snapRef.current?.anchorsById.get(id);
      const f = snapRef.current?.fragmentsById.get(id);
      const text = a ? `${a.book} ${a.chapter}:${a.verse}` : f ? f.label : id;
      const pos = (evt as unknown as { renderedPosition?: { x: number; y: number } }).renderedPosition ?? { x: 0, y: 0 };
      setTooltip({ x: pos.x, y: pos.y, text });
    });

    cy.on("mouseover", "edge", (evt: EventObject) => {
      evt.target.addClass("hover");
      cy.container()?.style.setProperty("cursor", "pointer");
      const d = graphRef.current.byId.get(String(evt.target.id()));
      if (!d) return;
      const pos = (evt as unknown as { renderedPosition?: { x: number; y: number } }).renderedPosition ?? { x: 0, y: 0 };
      const merged = d.count > 1 ? ` · ×${d.count} merged` : "";
      setTooltip({ x: pos.x, y: pos.y, text: `${d.type} · ${d.method} · ${Math.round(d.confidence * 100)}%${merged}` });
    });

    cy.on("mouseout", () => {
      cy.elements().removeClass("hover");
      cy.container()?.style.removeProperty("cursor");
      setTooltip(null);
    });
  };

  // Keep the focus verse inside the chapter being read (Bible view only).
  useEffect(() => {
    if (sourceKind !== "bible") return;
    if (chapterVerses.length && !chapterVerses.some((a) => a.id === selected)) {
      setSelected(chapterVerses[0].id);
      setInspect(null);
    }
    // `selected` intentionally read from closure: only chapter changes trigger this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterVerses, sourceKind]);

  // Reading translation falls back when a chapter lacks it (e.g. Greek in the OT).
  useEffect(() => {
    if (chapterTranslations.length && !chapterTranslations.includes(translation)) {
      setTranslation(chapterTranslations[0]);
    }
  }, [chapterTranslations, translation]);

  // Bring the focused verse / fragment into view when selection changes.
  useEffect(() => {
    const elId = sourceKind === "bible" ? `verse-${selected}` : `frag-${selected}`;
    document.getElementById(elId)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selected, sourceKind, workGroup]);

  const chapterIdx = chapters.indexOf(chapter);
  const goChapter = (delta: number) => {
    const next = chapters[chapterIdx + delta];
    if (next !== undefined) setChapter(next);
  };

  const focusLabel = sourceKind === "bible"
    ? selectedAnchor ? `${selectedAnchor.book} ${selectedAnchor.chapter}:${selectedAnchor.verse}` : ""
    : activeWork?.short ?? activeWork?.title ?? "";

  const ask = async () => {
    const q = question.trim() || `Explain ${focusLabel || "the selected passage"}.`;
    setAsking(true);
    setAskError(null);
    try {
      const res = await fetch(API_BASE + "/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, focus: sourceKind === "bible" ? selected : null }),
      });
      if (!res.ok) throw new Error("HTTP " + res.status + ": " + (await res.text()).slice(0, 300));
      const data = (await res.json()) as AskResult & { error?: string };
      if (data.error) throw new Error(data.error);
      setAskResult(data);
      setSidecarOk(true);
    } catch (e) {
      setSidecarOk(false);
      setAskError(e instanceof Error ? e.message : String(e));
    } finally {
      setAsking(false);
    }
  };

  const modeTabs = (
    <div className="pane-modes">
      <button className={`tab${paneMode === "read" ? " active" : ""}`} onClick={() => setPaneMode("read")}>Read</button>
      <button className={`tab${paneMode === "ask" ? " active" : ""}`} onClick={() => setPaneMode("ask")}>Ask</button>
      {paneMode === "ask" && (
        <span className={`sidecar-status${sidecarOk === false ? " down" : ""}`}>
          {sidecarOk === null ? "checking sidecar…" : sidecarOk ? "sidecar connected" : "sidecar offline"}
        </span>
      )}
    </div>
  );

  const askPanel = (
    <div className="ask-pane">
      {sidecarOk === false && (
        <div className="ask-offline">
          <span><strong>Sidecar offline.</strong> Start it from the project root:</span>
          <code>cd pipeline &amp;&amp; ../.venv/bin/python -m sensus_pipeline.sidecar</code>
        </div>
      )}
      <textarea
        className="ask-input"
        rows={3}
        placeholder={focusLabel ? `Ask about ${focusLabel} or anything in the corpus…` : "Ask a question about Scripture, the Fathers, or the Summa…"}
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
      />
      <div className="ask-actions">
        <button className="ctrl-btn primary" onClick={ask} disabled={asking}>{asking ? "Thinking…" : "Ask"}</button>
        <button className="ctrl-btn" onClick={() => { setQuestion(""); setAskResult(null); setAskError(null); }} disabled={asking}>Clear</button>
        {focusLabel && <span className="ask-focus">focus: {focusLabel}</span>}
      </div>
      {askError && <p className="error">{askError}</p>}
      {askResult && (
        <div className="ask-result">
          <div className="ask-answer">
            <AnswerText answer={askResult.answer} citations={askResult.citations} onCite={navigate} />
          </div>
          {askResult.invalid_citations.length > 0 && (
            <p className="error">Model cited entries outside the supplied context (ignored): {askResult.invalid_citations.join(", ")}</p>
          )}
          {askResult.citations.length > 0 && (
            <div className="ask-citations">
              {askResult.citations.map((c) => (
                <button
                  key={c.n}
                  className="cite-chip"
                  title={c.label}
                  onClick={() => { const target = c.anchor ?? c.id; if (target.startsWith("cf:") || snap?.fragmentsById.has(target)) navigate(target); }}
                >
                  <span className="cite-n">[{c.n}]</span> {c.label}
                </button>
              ))}
            </div>
          )}
          <div className="ask-meta">model: {askResult.model} · {askResult.context_entries} context entries</div>
        </div>
      )}
    </div>
  );

  return (
    <div className="app">
      {/* ── Top-level menu ─────────────────────────────────────────── */}
      <header className="topbar">
        <h1 className="brand">
          Resonance Sensus<span className="dot">.</span>
        </h1>
        <nav className="source-menu" aria-label="Sources">
          <button className={`source-tab${sourceKind === "bible" ? " active" : ""}`} onClick={openBible}>
            Scripture
          </button>
          <select
            className="source-select"
            aria-label="Library"
            value={sourceKind === "work" ? workId ?? "" : ""}
            onChange={(e) => {
              if (e.target.value) openWork(e.target.value);
              else openBible();
            }}
          >
            <option value="">Library ({snap?.works.length ?? 0} works)…</option>
            {snap?.works.map((w) => (
              <option key={w.id} value={w.id}>{w.short ?? w.title}</option>
            ))}
          </select>
        </nav>
        <button className="source-tab" onClick={refresh} title="Reload corpus snapshot from disk">
          ↻ Reload
        </button>
        <span className="meta">
          {snap ? `${snap.meta.counts.edges.toLocaleString()} edges · ${snap.meta.translations.join(" / ")}` : "loading…"}
        </span>
      </header>

      {/* ── Selector strip (book/chapter/verse OR work/group) ──────── */}
      <div className="selectorbar">
        <nav className="breadcrumb" aria-label="Current passage">
          {sourceKind === "bible" ? (
            <>
              <span className="crumb">Scripture</span>
              <span className="crumb-sep" aria-hidden="true">›</span>
              <span className="crumb current">
                {book} {chapter}{selectedAnchor ? `:${selectedAnchor.verse}` : ""}
              </span>
            </>
          ) : (
            <>
              <span className="crumb">{activeWork?.short ?? activeWork?.title ?? "Work"}</span>
              {activeGroup && (
                <>
                  <span className="crumb-sep" aria-hidden="true">›</span>
                  <span className="crumb current">{activeGroup}</span>
                </>
              )}
            </>
          )}
        </nav>
        {sourceKind === "bible" ? (
          <>
            <select value={book} onChange={(e) => { setBook(e.target.value); setChapter(1); }}>
              {snap?.books.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            <select value={chapter} onChange={(e) => setChapter(Number(e.target.value))}>
              {chapters.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <div className="verse-strip">
              {chapterVerses.map((a) => (
                <button key={a.id} className={`pill${a.id === selected ? " active" : ""}`} onClick={() => navigate(a.id)}>
                  {a.verse}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <span className="selector-label">{activeWork?.title}</span>
            {workGroups.length > 1 && (
              <select
                value={activeGroup ?? ""}
                onChange={(e) => {
                  const g = e.target.value;
                  const first = workFragments.find((f) => fragmentGroup(f) === g);
                  if (first) navigate(first.id);
                }}
              >
                {workGroups.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            )}
            <div className="verse-strip">
              {workGroups.map((g) => (
                <button
                  key={g}
                  className={`pill${g === activeGroup ? " active" : ""}`}
                  onClick={() => {
                    const first = workFragments.find((f) => fragmentGroup(f) === g);
                    if (first) navigate(first.id);
                  }}
                >
                  {g}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {error && <p className="error">{error} — run `python -m sensus_pipeline.export_snapshot` first.</p>}

      {snap && (
        <div className="panels">
          {/* ── Reading pane ─────────────────────────────────────────── */}
          {sourceKind === "bible" ? (
            <section className="panel">
              {modeTabs}
              {paneMode === "ask" ? askPanel : (
              <>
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
                      onClick={() => navigate(a.id)}
                    >
                      <span className="vnum">{a.verse}</span>
                      <span className="vtext">{v.text}</span>
                    </p>
                  );
                })}
              </div>

              <h3 className="section-title">
                Parallel witness{selectedAnchor ? ` · ${selectedAnchor.chapter}:${selectedAnchor.verse}` : ""}
              </h3>
              {selectedAnchor && (snap.versesByAnchor.get(selectedAnchor.id) ?? []).map((v) => (
                <div key={v.id} className="reader-verse">
                  <span className={`translation-badge t-${v.translation}`}>{TRANSLATION_LABEL[v.translation] ?? v.translation}</span>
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
              </>
              )}
            </section>
          ) : (
            <section className="panel">
              {modeTabs}
              {paneMode === "ask" ? askPanel : (
              <>
              <h2 className="panel-title">
                <span className="ref">{activeWork?.title ?? "Work"}</span>
                <span className="muted">
                  {activeWork?.author}{activeWork?.era ? ` · ${activeWork.era}` : ""}
                </span>
              </h2>
              {groupFragments.map((f) => (
                <div
                  key={f.id}
                  id={`frag-${f.id}`}
                  className={`verse-row frag-row${f.id === selected ? " selected" : ""}`}
                  onClick={() => navigate(f.id)}
                >
                  <div className="frag-label">{f.label}</div>
                  <div className="verse-text fragment-body">{f.text}</div>
                </div>
              ))}
              {activeWork && <p className="empty">Text: {activeWork.license}</p>}
              </>
              )}
            </section>
          )}

          {/* ── Graph pane ───────────────────────────────────────────── */}
          <section className="panel">
            <div className="graph-head">
              <h2 className="panel-title">Context graph</h2>
              <span className="graph-stats">
                {graph.nNodes} nodes · {graph.nEdges} relations{expanded.length ? ` · ${expanded.length} expanded` : ""}
              </span>
            </div>
            <div className="graph-toolbar">
              <button className="ctrl-btn" onClick={goBack} disabled={!history.length} title="Back to previous verse">← Back</button>
              <span className="toolbar-sep" />
              <button className={`ctrl-btn${!view3d ? " active" : ""}`} onClick={() => setView3d(false)} title="2D graph view">2D</button>
              <button className={`ctrl-btn${view3d ? " active" : ""}`} onClick={() => setView3d(true)} title="3D topological mesh (experimental)">3D</button>
              <span className="toolbar-sep" />
              {view3d ? (
                <>
                  <button className={`ctrl-btn${show3dLabels ? " active" : ""}`} onClick={() => setShow3dLabels((v) => !v)} title="Toggle node labels">Labels</button>
                  <button className={`ctrl-btn${orbit3d ? " active" : ""}`} onClick={() => setOrbit3d((v) => !v)} title="Toggle slow auto-orbit">Orbit</button>
                  <button className="ctrl-btn" onClick={resetLayout} title="Re-run 3D layout">Re-layout</button>
                  <button className="ctrl-btn" onClick={fitGraph} title="Fit 3D graph to view">Fit</button>
                </>
              ) : (
                <>
                  <button className="ctrl-btn" onClick={() => zoomBy(1.3)} title="Zoom in">+</button>
                  <button className="ctrl-btn" onClick={() => zoomBy(1 / 1.3)} title="Zoom out">−</button>
                  <button className="ctrl-btn" onClick={fitGraph} title="Fit graph to view">Fit</button>
                  <button className="ctrl-btn" onClick={resetLayout} title="Re-run layout">Reset</button>
                  <span className="toolbar-sep" />
                  <select className="ctrl-select" value={layoutName} onChange={(e) => setLayoutName(e.target.value as LayoutName)} title="Layout">
                    <option value="fcose">Force</option>
                    <option value="concentric">Radial</option>
                    <option value="breadthfirst">Hierarchy</option>
                    <option value="circle">Circle</option>
                  </select>
                </>
              )}
            </div>

            <div className="graph-filters">
              {EDGE_TYPES.map(({ type, label }) => (
                <button
                  key={type}
                  className={`chip${hiddenTypes.has(type) ? " off" : ""}`}
                  onClick={() => toggleType(type)}
                  title={`Toggle ${label.toLowerCase()} edges`}
                >
                  <span className="chip-dot" style={{ background: EDGE_COLOR[type] }} />
                  {label}
                </button>
              ))}
              <label className="conf" title="Maximum relations shown (strongest first)">
                max
                <select className="ctrl-select" value={maxRelations} onChange={(e) => setMaxRelations(Number(e.target.value))}>
                  <option value={12}>12</option>
                  <option value={24}>24</option>
                  <option value={48}>48</option>
                  <option value={120}>120</option>
                </select>
              </label>
              <label className="conf" title="Hide relations below this confidence">
                min confidence
                <input type="range" min={0} max={1} step={0.05} value={minConfidence} onChange={(e) => setMinConfidence(Number(e.target.value))} />
                <span>{Math.round(minConfidence * 100)}%</span>
              </label>
            </div>

            <div className="graph-stage">
              {view3d ? (
                <Suspense fallback={<div className="graph-box graph-loading">Loading 3D engine…</div>}>
                  {/* No key={selected}: remounting per verse leaks WebGL contexts.
                      Graph3D updates its data in place (reheat + refit). */}
                  <Graph3DErrorBoundary onReset={() => setView3d(false)}>
                    <Graph3D
                      ref={graph3dRef}
                      nodes={mesh.nodes}
                      links={mesh.links}
                      onNodeClick={on3dNodeClick}
                      onLinkClick={on3dLinkClick}
                      showLabels={show3dLabels}
                      autoOrbit={orbit3d}
                    />
                  </Graph3DErrorBoundary>
                </Suspense>
              ) : (
                <CytoscapeComponent
                  elements={graph.elements}
                  stylesheet={STYLESHEET as never}
                  className="graph-box"
                  layout={layoutOptions(layoutName) as never}
                  cy={onCy}
                />
              )}
              {graph.nEdges === 0 && (
                <div className="graph-empty">No relations mapped to this passage yet.</div>
              )}
              {tooltip && !view3d && (
                <div
                  className="graph-tooltip"
                  style={{
                    left: `min(${tooltip.x + 14}px, calc(100% - 292px))`,
                    top: `min(${tooltip.y + 14}px, calc(100% - 60px))`,
                  }}
                >
                  {tooltip.text}
                </div>
              )}
            </div>

            <div className="graph-hint">
              {view3d
                ? "3D mesh: drag to orbit · scroll to zoom · click a node to focus it · click a link to inspect it"
                : "←/→ step through verses · click a verse to focus it · double-click a verse to expand its neighbors · click a line for provenance · solid = curated · dashed = computed · dotted = inferred"}
            </div>

            {/* Inspection panel: provenance of a clicked relation, or a fragment's text */}
            <div className={`edge-annotation${inspect ? "" : " empty"}`}>
              {inspect?.kind === "edge" ? (
                <>
                  <div className="row1">
                    <span className="etype" style={{ color: EDGE_COLOR[inspect.detail.type] ?? "#cfd6e0" }}>{inspect.detail.type}</span>
                    <span className={`method ${inspect.detail.method}`}>{inspect.detail.method}</span>
                    <span className="conf-meter" aria-hidden="true">
                      <span style={{ width: `${inspect.detail.confidence * 100}%` }} />
                    </span>
                    <span>confidence {(inspect.detail.confidence * 100).toFixed(0)}%</span>
                    <span style={{ color: "#6d7580" }}>source: {inspect.detail.source}</span>
                    {inspect.detail.count > 1 && <span style={{ color: "#6d7580" }}>×{inspect.detail.count} merged</span>}
                  </div>
                  <div className="endpoints">{inspect.detail.fromLabel} → {inspect.detail.toLabel}</div>
                  <div className="evidence">evidence: {inspect.detail.evidence || "—"}</div>
                </>
              ) : inspect?.kind === "fragment" ? (
                <>
                  <div className="row1">
                    <span className="etype" style={{ color: "#d9a441" }}>{inspect.fragment.label}</span>
                    <span style={{ color: "#6d7580" }}>fragment</span>
                  </div>
                  <div className="fragment-text">{inspect.fragment.text}</div>
                </>
              ) : (
                "Click a relation for its provenance, or an amber fragment to read its commentary."
              )}
            </div>
          </section>
        </div>
      )}
      <footer className="attribution">
        Texts: Douay-Rheims (PD) · Clementine Vulgate (PD) · SBLGNT (free use with attribution) · Catena Aurea (PD, tr.
        Newman) · 1 Enoch (PD, tr. Charles) · ANF/NPNF/Summa (PD, CCEL) · Cross-references: OpenBible.info (CC BY 4.0)
      </footer>
    </div>
  );
}
