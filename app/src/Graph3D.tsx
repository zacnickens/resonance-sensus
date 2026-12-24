// Experimental 3D topological mesh view of the context graph (three.js via
// 3d-force-graph). Same ego-network data as the 2D Cytoscape view: nodes =
// anchors/fragments, directed links = provenance-typed relations.
//
// Performance choices:
//  - lazy-loaded by App (three.js only fetched when 3D is opened)
//  - warmupTicks + cooldownTicks + d3AlphaDecay: layout settles quickly
//  - particles only for small graphs; sprite text shrinks on dense graphs
//  - resize-aware, torn down cleanly (_destructor)
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import ForceGraph3D from "3d-force-graph";
import type { ForceGraph3DInstance } from "3d-force-graph";
import SpriteText from "three-spritetext";
import * as THREE from "three";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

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
};

const escapeHtml = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] ?? c));

const Graph3D = forwardRef<Graph3DHandle, Props>(function Graph3D(
  { nodes, links, onNodeClick, onLinkClick, showLabels, autoOrbit },
  ref
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fgRef = useRef<ForceGraph3DInstance<MeshNode, MeshLink> | null>(null);
  const nodeClickRef = useRef(onNodeClick);
  nodeClickRef.current = onNodeClick;
  const linkClickRef = useRef(onLinkClick);
  linkClickRef.current = onLinkClick;
  const showLabelsRef = useRef(showLabels);
  showLabelsRef.current = showLabels;
  const autoOrbitRef = useRef(autoOrbit);
  autoOrbitRef.current = autoOrbit;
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
      // d3ReheatSimulation() is broken in three-forcegraph 1.44.6 (calls
      // state.resetCountdown which does not exist on state). Setting graphData
      // with fresh copies re-seeds the simulation and restarts the countdown.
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
      .backgroundColor("#0e1116")
      .showNavInfo(false)
      .width(el.clientWidth)
      .height(el.clientHeight || 420)
      .nodeRelSize(5)
      .nodeVal((n) => (n.kind === "center" ? 5 : n.kind === "fragment" ? 0.9 : 1.6))
      .nodeColor((n) => (n.kind === "center" ? "#ffd76a" : n.kind === "fragment" ? "#e0a043" : "#4f8cff"))
      .nodeOpacity(0.95)
      .nodeResolution(12)
      .nodeLabel((n) =>
        `<div style="color:#ffd76a;background:#0e1116;padding:2px 6px;border-radius:4px;font-size:11px">${escapeHtml(n.label)}</div>`)
      // persistent label plates added on top of the default spheres
      .nodeThreeObjectExtend(true)
      .nodeThreeObject((n: MeshNode) => {
        if (!showLabelsRef.current) return new THREE.Object3D();
        const sprite = new SpriteText(n.label);
        sprite.color = n.kind === "center" ? "#ffd76a" : "#cfd6e0";
        sprite.textHeight = n.kind === "center" ? labelSizeRef.current.center : labelSizeRef.current.other;
        sprite.fontWeight = n.kind === "center" ? "700" : "400";
        sprite.padding = 0.5;
        sprite.backgroundColor = "rgba(14,17,22,0.8)";
        sprite.borderRadius = 2;
        return sprite;
      })
      .linkColor((l) => l.color)
      .linkOpacity(0.55)
      .linkWidth((l) => Math.max(0.4, l.width * 0.55))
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
        // Guard: the destructor mutates the simulation, which may fire engineStop.
        if (fgRef.current === fg) fg.zoomToFit(400, 20);
      });

    // HDR glow on the bright node/link colors.
    try {
      fg.postProcessingComposer().addPass(
        new UnrealBloomPass(new THREE.Vector2(el.clientWidth, el.clientHeight), 0.55, 0.5, 0.18)
      );
    } catch (err) {
      console.warn("bloom pass unavailable:", err);
    }

    const charge = fg.d3Force("charge") as unknown as { strength?: (v: number) => void } | null;
    charge?.strength?.(-300);
    const linkForce = fg.d3Force("link") as unknown as { distance?: (v: number) => void } | null;
    linkForce?.distance?.(110);

    const controls = fg.controls() as unknown as {
      autoRotate?: boolean; autoRotateSpeed?: number; enableDamping?: boolean; dampingFactor?: number;
    } | null;
    if (controls) {
      controls.autoRotate = autoOrbitRef.current;
      controls.autoRotateSpeed = 0.6;
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
    }

    fgRef.current = fg;
    // Dev-only hook for automated UI checks (Playwright projects node coordinates
    // via graph2ScreenCoords). Not present in production builds.
    if ((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) {
      (window as unknown as Record<string, unknown>).__sensusGraph3D = fg;
    }

    const ro = new ResizeObserver(() => {
      if (containerRef.current) fg.width(containerRef.current.clientWidth).height(containerRef.current.clientHeight);
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      // The library's _destructor only calls renderer.dispose(); without
      // forceContextLoss() each unmount leaks a WebGL context and the webview
      // eventually refuses new contexts (app freezes).
      try {
        fg.renderer().forceContextLoss();
      } catch (err) {
        console.warn("forceContextLoss failed:", err);
      }
      fg._destructor();
      fgRef.current = null;
      if ((window as unknown as Record<string, unknown>).__sensusGraph3D === fg) {
        delete (window as unknown as Record<string, unknown>).__sensusGraph3D;
      }
    };
  }, []);

  // Feed data (also re-runs when the label toggle changes so sprites rebuild).
  useEffect(() => {
    const fg = fgRef.current;
    if (!fg) return;
    labelSizeRef.current = links.length > 60 ? { center: 7, other: 5 } : { center: 9, other: 6.5 };
    particlesRef.current = links.length > 60 ? 0 : 2;
    // Copy nodes/links: the force engine mutates them (x, y, z, __threeObj).
    // Fresh objects get fresh initial positions, so a new verse really is a new mesh.
    fg.graphData({
      nodes: nodes.map((n) => ({ ...n })),
      links: links.map((l) => ({ ...l })),
    });
    // graphData() restarts the force simulation and countdown internally.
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
