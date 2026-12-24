// Experimental 3D topological mesh view of the context graph (three.js via
// 3d-force-graph). Same ego-network data as the 2D Cytoscape view: nodes =
// anchors/fragments, directed links = provenance-typed relations.
//
// Invariants preserved from HANDOFF.md:
//  - lazy-loaded by GraphPane (three.js only fetched when 3D is opened)
//  - single ForceGraph3D instance per 3D session (never remount with key={selected})
//  - forceContextLoss() + _destructor() on unmount to prevent WebGL context leaks
//  - reheat via fresh graphData() copies (d3ReheatSimulation is broken in 1.44.6)
//  - dev-only window.__sensusGraph3D hook for Playwright checks
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import ForceGraph3D from "3d-force-graph";
import type { ForceGraph3DInstance } from "3d-force-graph";
import SpriteText from "three-spritetext";
import * as THREE from "three";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

export type MeshNode = {
  id: string;
  label: string;
  kind: "center" | "anchor" | "expanded" | "fragment";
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

export type Graph3DHandle = {
  zoomToFit: () => void;
  reheat: () => void;
};

type Props = {
  nodes: MeshNode[];
  links: MeshLink[];
  onNodeClick: (id: string) => void;
  onLinkClick: (id: string) => void;
  showLabels: boolean;
  autoOrbit: boolean;
  isDark?: boolean;
};

const escapeHtml = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] ?? c));

const Graph3D = forwardRef<Graph3DHandle, Props>(function Graph3D(
  { nodes, links, onNodeClick, onLinkClick, showLabels, autoOrbit, isDark = true },
  ref
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fgRef = useRef<ForceGraph3DInstance<MeshNode, MeshLink> | null>(null);
  const bloomRef = useRef<UnrealBloomPass | null>(null);
  const nodeClickRef = useRef(onNodeClick);
  nodeClickRef.current = onNodeClick;
  const linkClickRef = useRef(onLinkClick);
  linkClickRef.current = onLinkClick;
  const showLabelsRef = useRef(showLabels);
  showLabelsRef.current = showLabels;
  const autoOrbitRef = useRef(autoOrbit);
  autoOrbitRef.current = autoOrbit;
  const isDarkRef = useRef(isDark);
  isDarkRef.current = isDark;
  const labelSizeRef = useRef({ center: 9, other: 6.5 });
  const particlesRef = useRef(2);
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const linksRef = useRef(links);
  linksRef.current = links;

  useImperativeHandle(ref, () => ({
    zoomToFit: () => fgRef.current?.zoomToFit(400, 20),
    reheat: () => {
      const fg = fgRef.current;
      if (!fg) return;
      // d3ReheatSimulation() is broken in three-forcegraph 1.44.6.
      fg.graphData({
        nodes: nodesRef.current.map((n) => ({ ...n })),
        links: linksRef.current.map((l) => ({ ...l })),
      });
    },
  }));

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const fg = new ForceGraph3D(el, {
      controlType: "orbit",
      rendererConfig: { antialias: true, powerPreference: "high-performance" },
    }) as unknown as ForceGraph3DInstance<MeshNode, MeshLink>;

    fg
      .backgroundColor(isDarkRef.current ? "#0d1016" : "#f3ede1")
      .showNavInfo(false)
      .width(el.clientWidth)
      .height(el.clientHeight || 420)
      .nodeRelSize(5)
      .nodeVal((n) => (n.kind === "center" ? 5 : n.kind === "expanded" ? 2.6 : n.kind === "fragment" ? 0.9 : 1.6))
      .nodeColor((n) => {
        if (isDarkRef.current) {
          return n.kind === "center" ? "#ffd76a" : n.kind === "fragment" ? "#e0a043" : "#4f8cff";
        }
        return n.kind === "center" ? "#b87a1a" : n.kind === "fragment" ? "#a86b18" : "#2c5db8";
      })
      .nodeOpacity(0.95)
      .nodeResolution(12)
      .nodeLabel((n) => {
        const bg = isDarkRef.current ? "#0d1016" : "#fffcf6";
        const col = isDarkRef.current ? "#ffd76a" : "#25201a";
        const bdr = isDarkRef.current ? "#363d48" : "#d8cebc";
        return `<div style="color:${col};background:${bg};border:1px solid ${bdr};padding:3px 7px;border-radius:5px;font-size:11px">${escapeHtml(n.label)}</div>`;
      })
      .nodeThreeObjectExtend(true)
      .nodeThreeObject((n: MeshNode) => {
        if (!showLabelsRef.current) return new THREE.Object3D();
        const sprite = new SpriteText(n.label);
        if (isDarkRef.current) {
          sprite.color = n.kind === "center" ? "#ffd76a" : "#cfd6e0";
          sprite.backgroundColor = "rgba(13,16,22,0.82)";
        } else {
          sprite.color = n.kind === "center" ? "#6e4608" : "#25201a";
          sprite.backgroundColor = "rgba(255,252,246,0.9)";
        }
        sprite.textHeight = n.kind === "center" ? labelSizeRef.current.center : labelSizeRef.current.other;
        sprite.fontWeight = n.kind === "center" ? "700" : "400";
        sprite.padding = 0.6;
        sprite.borderRadius = 2;
        return sprite;
      })
      .linkColor((l) => l.color)
      .linkOpacity(0.58)
      .linkWidth((l) => Math.max(0.45, l.width * 0.55))
      .linkCurvature(0.12)
      .linkResolution(6)
      .linkDirectionalArrowLength(3.5)
      .linkDirectionalArrowRelPos(1)
      .linkDirectionalArrowResolution(6)
      .linkDirectionalParticles((l) => {
        if (particlesRef.current === 0) return 0;
        return l.method === "curated" ? 2 : 1;
      })
      .linkDirectionalParticleWidth(1.3)
      .linkDirectionalParticleSpeed(0.006)
      .linkDirectionalParticleColor((l) => l.color)
      .linkLabel((l) => `${l.type} · ${l.method}`)
      .warmupTicks(30)
      .cooldownTicks(140)
      .d3AlphaDecay(0.02)
      .d3VelocityDecay(0.35)
      .onNodeClick((n) => nodeClickRef.current(n.id))
      .onLinkClick((l) => linkClickRef.current(l.id))
      .onEngineStop(() => {
        if (fgRef.current === fg) fg.zoomToFit(400, 20);
      });

    try {
      const bloom = new UnrealBloomPass(
        new THREE.Vector2(el.clientWidth, el.clientHeight),
        0.42,
        0.45,
        0.45
      );
      // UnrealBloomPass is additive and washes out light vellum backgrounds + dark sprites.
      bloom.enabled = isDarkRef.current;
      bloomRef.current = bloom;
      fg.postProcessingComposer().addPass(bloom);
    } catch (err) {
      console.warn("bloom pass unavailable:", err);
    }

    const charge = fg.d3Force("charge") as unknown as { strength?: (v: number) => void } | null;
    charge?.strength?.(-300);
    const linkForce = fg.d3Force("link") as unknown as { distance?: (v: number) => void } | null;
    linkForce?.distance?.(110);

    const controls = fg.controls() as unknown as {
      autoRotate?: boolean;
      autoRotateSpeed?: number;
      enableDamping?: boolean;
      dampingFactor?: number;
    } | null;
    if (controls) {
      controls.autoRotate = autoOrbitRef.current;
      controls.autoRotateSpeed = 0.6;
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
    }

    fgRef.current = fg;
    if ((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) {
      (window as unknown as Record<string, unknown>).__sensusGraph3D = fg;
    }

    const ro = new ResizeObserver(() => {
      if (containerRef.current) {
        fg.width(containerRef.current.clientWidth).height(containerRef.current.clientHeight);
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      try {
        fg.renderer().forceContextLoss();
      } catch (err) {
        console.warn("forceContextLoss failed:", err);
      }
      fg._destructor();
      fgRef.current = null;
      bloomRef.current = null;
      if ((window as unknown as Record<string, unknown>).__sensusGraph3D === fg) {
        delete (window as unknown as Record<string, unknown>).__sensusGraph3D;
      }
    };
  }, []);

  // Sync theme changes without recreating WebGL context
  useEffect(() => {
    const fg = fgRef.current;
    if (!fg) return;
    isDarkRef.current = isDark;
    fg.backgroundColor(isDark ? "#0d1016" : "#f3ede1");
    fg.linkOpacity(isDark ? 0.6 : 0.88);
    fg.nodeColor((n) => {
      if (isDark) {
        return n.kind === "center" ? "#ffd76a" : n.kind === "fragment" ? "#e0a043" : "#4f8cff";
      }
      return n.kind === "center" ? "#9a6510" : n.kind === "fragment" ? "#a86b18" : "#2c5db8";
    });
    fg.nodeThreeObject((n: MeshNode) => {
      if (!showLabelsRef.current) return new THREE.Object3D();
      const sprite = new SpriteText(n.label);
      if (isDark) {
        sprite.color = n.kind === "center" ? "#ffd76a" : "#cfd6e0";
        sprite.backgroundColor = "rgba(13,16,22,0.82)";
      } else {
        sprite.color = n.kind === "center" ? "#5f3b05" : "#241f19";
        sprite.backgroundColor = "rgba(251,248,242,0.92)";
      }
      sprite.textHeight = n.kind === "center" ? labelSizeRef.current.center : labelSizeRef.current.other;
      sprite.fontWeight = n.kind === "center" ? "700" : "500";
      sprite.padding = 0.6;
      sprite.borderRadius = 2;
      return sprite;
    });
    if (bloomRef.current) {
      bloomRef.current.enabled = isDark;
    }
    fg.graphData({
      nodes: nodesRef.current.map((n) => ({ ...n })),
      links: linksRef.current.map((l) => ({ ...l })),
    });
  }, [isDark]);

  // Feed data (also re-runs when the label toggle changes so sprites rebuild).
  useEffect(() => {
    const fg = fgRef.current;
    if (!fg) return;
    labelSizeRef.current = links.length > 60 ? { center: 7, other: 5 } : { center: 9, other: 6.5 };
    particlesRef.current = links.length > 60 ? 0 : 2;
    fg.graphData({
      nodes: nodes.map((n) => ({ ...n })),
      links: links.map((l) => ({ ...l })),
    });
    const timer = window.setTimeout(() => {
      if (fgRef.current === fg) fg.zoomToFit(400, 20);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [nodes, links, showLabels]);

  useEffect(() => {
    const controls = fgRef.current?.controls() as unknown as { autoRotate?: boolean } | undefined;
    if (controls) controls.autoRotate = autoOrbit;
  }, [autoOrbit]);

  return <div ref={containerRef} className="graph-box" />;
});

export default Graph3D;
