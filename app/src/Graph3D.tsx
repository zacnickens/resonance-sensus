// Experimental 3D topological mesh view of the context graph (three.js via
// 3d-force-graph). Same ego-network data as the 2D Cytoscape view: nodes =
// anchors/fragments, directed links = provenance-typed relations.
import { useEffect, useRef } from "react";
import ForceGraph3D from "3d-force-graph";
import type { ForceGraph3DInstance } from "3d-force-graph";
import SpriteText from "three-spritetext";

export type MeshNode = {
  id: string;
  label: string;
  kind: "center" | "anchor" | "fragment";
};

export type MeshLink = {
  id: string;
  source: string;
  target: string;
  type: string;
  color: string;
  opacity: number;
  width: number;
  method: string;
};

type Props = {
  nodes: MeshNode[];
  links: MeshLink[];
  onNodeClick: (id: string) => void;
  onLinkClick: (id: string) => void;
};

const escapeHtml = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] ?? c));

export default function Graph3D({ nodes, links, onNodeClick, onLinkClick }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fgRef = useRef<ForceGraph3DInstance<MeshNode, MeshLink> | null>(null);
  const nodeClickRef = useRef(onNodeClick);
  nodeClickRef.current = onNodeClick;
  const linkClickRef = useRef(onLinkClick);
  linkClickRef.current = onLinkClick;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const fg = new ForceGraph3D(el) as unknown as ForceGraph3DInstance<MeshNode, MeshLink>;
    fg
      .backgroundColor("#171a1f")
      .showNavInfo(false)
      .width(el.clientWidth)
      .height(el.clientHeight || 420)
      .nodeRelSize(5)
      .nodeVal((n) => (n.kind === "center" ? 4 : n.kind === "fragment" ? 0.8 : 1.1))
      .nodeColor((n) => (n.kind === "center" ? "#e8c977" : n.kind === "fragment" ? "#a3702c" : "#3d74c9"))
      .nodeOpacity(0.95)
      .nodeLabel((n) =>
        `<div style="color:#e8c977;background:#101216;padding:2px 6px;border-radius:4px;font-size:11px">${escapeHtml(n.label)}</div>`)
      // persistent label plates added on top of the default spheres
      .nodeThreeObjectExtend(true)
      .nodeThreeObject((n: MeshNode) => {
        const sprite = new SpriteText(n.label);
        sprite.color = n.kind === "center" ? "#e8c977" : "#cfd6e0";
        sprite.textHeight = n.kind === "center" ? 9 : 6.5;
        sprite.fontWeight = n.kind === "center" ? "700" : "400";
        sprite.padding = 0.5;
        sprite.backgroundColor = "rgba(16,18,22,0.75)";
        sprite.borderRadius = 2;
        return sprite;
      })
      .linkColor((l) => l.color)
      .linkOpacity(0.6)
      .linkWidth((l) => Math.max(0.4, l.width * 0.5))
      .linkDirectionalArrowLength(3)
      .linkDirectionalArrowRelPos(1)
      .linkLabel((l) => `${l.type} · ${l.method}`)
      .onNodeClick((n) => nodeClickRef.current(n.id))
      .onLinkClick((l) => linkClickRef.current(l.id))
      .onEngineStop(() => fg.zoomToFit(400, 60));

    const charge = fg.d3Force("charge") as unknown as { strength?: (v: number) => void } | null;
    charge?.strength?.(-200);
    const linkForce = fg.d3Force("link") as unknown as { distance?: (v: number) => void } | null;
    linkForce?.distance?.(85);

    fgRef.current = fg;

    const ro = new ResizeObserver(() => {
      if (containerRef.current) fg.width(containerRef.current.clientWidth).height(containerRef.current.clientHeight);
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      fg._destructor();
      fgRef.current = null;
    };
  }, []);

  useEffect(() => {
    const fg = fgRef.current;
    if (!fg) return;
    // Copy nodes/links: the force engine mutates them (x, y, z, __threeObj).
    fg.graphData({
      nodes: nodes.map((n) => ({ ...n })),
      links: links.map((l) => ({ ...l })),
    });
    const timer = window.setTimeout(() => fg.zoomToFit(400, 60), 600);
    return () => window.clearTimeout(timer);
  }, [nodes, links]);

  return <div ref={containerRef} className="graph-box" />;
}
