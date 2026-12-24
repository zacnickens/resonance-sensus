import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import cytoscape from "cytoscape";
import fcose from "cytoscape-fcose";
import CytoscapeComponent from "react-cytoscapejs";
import type { Core, ElementDefinition, EventObject } from "cytoscape";
import type { EdgeDetail } from "./GraphPane";
import type { Snapshot } from "../data/snapshot";
import { formatAnchorRef } from "../data/canon";

cytoscape.use(fcose);

export type LayoutName = "fcose" | "concentric" | "breadthfirst" | "circle";
export type LabelMode = "auto" | "all" | "focus";

export type Graph2DHandle = {
  fit: () => void;
  zoomBy: (factor: number) => void;
  resetLayout: () => void;
};

type Props = {
  elements: ElementDefinition[];
  nNodes: number;
  byId: Map<string, EdgeDetail>;
  snap: Snapshot;
  layoutName: LayoutName;
  labelMode: LabelMode;
  isDark: boolean;
  onNavigate: (id: string) => void;
  onExpand: (id: string) => void;
  onInspectEdge: (detail: EdgeDetail) => void;
  onInspectFragment: (fragmentId: string) => void;
  onClearInspect: () => void;
};

function layoutOptions(name: LayoutName): Record<string, unknown> {
  if (name === "fcose") {
    return {
      name: "fcose",
      quality: "proof",
      animate: true,
      animationDuration: 400,
      fit: true,
      padding: 46,
      nodeRepulsion: 65000,
      idealEdgeLength: 165,
      edgeElasticity: 0.35,
      gravity: 0.12,
      numIter: 2500,
      randomize: false,
      nodeSeparation: 95,
    };
  }
  if (name === "concentric") {
    return { name, animate: true, animationDuration: 400, fit: true, padding: 46, levelWidth: () => 2 };
  }
  return { name, animate: true, animationDuration: 400, fit: true, padding: 46 };
}

/** Place nodes evenly around the center before running force layout so star leaves never bunch. */
function seedRadialPositions(cy: Core): void {
  const nodes = cy.nodes();
  const n = nodes.length;
  if (n <= 1) return;
  const cx = Math.max(200, cy.width() / 2);
  const cyY = Math.max(160, cy.height() / 2);
  const r = Math.min(cx, cyY) * 0.72;
  let leafIdx = 0;
  const leafCount = Math.max(1, n - 1);
  nodes.forEach((node) => {
    if (node.data("kind") === "center") {
      node.position({ x: cx, y: cyY });
    } else {
      const angle = (2 * Math.PI * leafIdx) / leafCount - Math.PI / 2;
      const ring = leafIdx % 2 === 0 ? r : r * 0.78;
      node.position({ x: cx + ring * Math.cos(angle), y: cyY + ring * Math.sin(angle) });
      leafIdx += 1;
    }
  });
}

type Tooltip = { x: number; y: number; text: string };

export const Graph2D = forwardRef<Graph2DHandle, Props>(function Graph2D(
  {
    elements,
    nNodes,
    byId,
    snap,
    layoutName,
    labelMode,
    isDark,
    onNavigate,
    onExpand,
    onInspectEdge,
    onInspectFragment,
    onClearInspect,
  },
  ref
) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);
  const layoutRafRef = useRef<number | null>(null);
  const [tooltip, setTooltip] = useState<Tooltip | null>(null);

  // Refs for latest callbacks inside Cytoscape listeners bound once
  const byIdRef = useRef(byId);
  byIdRef.current = byId;
  const snapRef = useRef(snap);
  snapRef.current = snap;
  const navRef = useRef(onNavigate);
  navRef.current = onNavigate;
  const expandRef = useRef(onExpand);
  expandRef.current = onExpand;
  const edgeInspectRef = useRef(onInspectEdge);
  edgeInspectRef.current = onInspectEdge;
  const fragInspectRef = useRef(onInspectFragment);
  fragInspectRef.current = onInspectFragment;
  const clearInspectRef = useRef(onClearInspect);
  clearInspectRef.current = onClearInspect;

  const showAllLabels = labelMode === "all" || (labelMode === "auto" && nNodes <= 26);

  const stylesheet = useMemo(() => {
    const plateBg = isDark ? "#0d1016" : "#f7f2e8";
    const textColor = isDark ? "#dce2ea" : "#25201a";
    const centerFill = isDark ? "#e8c977" : "#b87a1a";
    const centerText = isDark ? "#f7e6b8" : "#5c3906";
    const centerBorder = isDark ? "#8a6d2f" : "#6e4608";
    const anchorFill = isDark ? "#4a84e3" : "#2c5db8";
    const fragFill = isDark ? "#c88e36" : "#a86b18";
    const borderCol = isDark ? "#181c24" : "#f3ede1";
    const selBorder = isDark ? "#ffffff" : "#1f1a14";

    return [
      {
        selector: "node",
        style: {
          label: showAllLabels ? "data(label)" : "",
          color: textColor,
          "font-size": "10px",
          "font-family": "Inter Variable, ui-sans-serif, system-ui, sans-serif",
          "text-wrap": "wrap",
          "text-max-width": "116px",
          "text-margin-y": -4,
          "text-background-color": plateBg,
          "text-background-opacity": 0.9,
          "text-background-padding": "3px",
          "text-background-shape": "roundrectangle",
        },
      },
      {
        selector: 'node[kind = "center"]',
        style: {
          label: "data(label)",
          shape: "star",
          "background-color": centerFill,
          width: 34,
          height: 34,
          "font-size": "11.5px",
          "font-weight": 700,
          color: centerText,
          "border-width": 2,
          "border-color": centerBorder,
        },
      },
      {
        selector: 'node[kind = "anchor"]',
        style: {
          shape: "ellipse",
          "background-color": anchorFill,
          width: 18,
          height: 18,
          "border-width": 1.5,
          "border-color": borderCol,
        },
      },
      {
        selector: 'node[kind = "expanded"]',
        style: {
          label: "data(label)",
          shape: "diamond",
          "background-color": anchorFill,
          width: 24,
          height: 24,
          "border-width": 2,
          "border-color": centerFill,
        },
      },
      {
        selector: 'node[kind = "fragment"]',
        style: {
          shape: "round-rectangle",
          "background-color": fragFill,
          width: 17,
          height: 12,
          "border-width": 1.5,
          "border-color": borderCol,
        },
      },
      {
        selector: "node.hover",
        style: {
          label: "data(label)",
          "border-width": 3,
          "border-color": centerFill,
          "z-index": 20,
        },
      },
      {
        selector: "node:selected",
        style: {
          label: "data(label)",
          "border-width": 3,
          "border-color": selBorder,
        },
      },
      {
        selector: "edge",
        style: {
          width: "data(width)",
          "line-color": "data(color)",
          opacity: "data(opacity)",
          "target-arrow-shape": "triangle",
          "target-arrow-color": "data(color)",
          "curve-style": "bezier",
          "line-style": "solid",
          "arrow-scale": 0.72,
        },
      },
      { selector: 'edge[method = "computed"]', style: { "line-style": "dashed" } },
      { selector: 'edge[method = "inferred"]', style: { "line-style": "dotted" } },
      { selector: "edge.hover", style: { opacity: 1, width: 3 } },
      {
        selector: "edge:selected",
        style: {
          width: 3,
          opacity: 1,
          label: "data(type)",
          "font-size": "8.5px",
          color: centerText,
          "text-background-color": plateBg,
          "text-background-opacity": 0.92,
          "text-background-padding": "3px",
        },
      },
    ];
  }, [isDark, showAllLabels]);

  const runLayout = (cy: Core, name: LayoutName) => {
    // A destroyed Cytoscape core has no renderer: cy.layout().run() then throws
    // "Cannot read properties of null (reading 'isHeadless')" in Core.headless.
    if (!cy || cy.destroyed() || cy.elements().length === 0) return;
    cy.resize();
    if (name === "fcose") seedRadialPositions(cy);
    cy.layout(layoutOptions(name) as never).run();
  };

  useImperativeHandle(ref, () => ({
    fit: () => cyRef.current?.fit(undefined, 36),
    zoomBy: (factor: number) => {
      const cy = cyRef.current;
      if (!cy) return;
      cy.zoom({
        level: cy.zoom() * factor,
        renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
      });
    },
    resetLayout: () => {
      const cy = cyRef.current;
      if (cy && !cy.destroyed()) runLayout(cy, layoutName);
    },
  }));

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy || elements.length === 0) return;
    const raf = window.requestAnimationFrame(() => runLayout(cy, layoutName));
    return () => window.cancelAnimationFrame(raf);
  }, [elements, layoutName]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    let raf = 0;
    const ro = new ResizeObserver(() => {
      window.cancelAnimationFrame(raf);
      raf = window.requestAnimationFrame(() => {
        const cy = cyRef.current;
        if (!cy || cy.destroyed()) return;
        cy.resize();
        cy.fit(undefined, 40);
      });
    });
    ro.observe(el);
    return () => {
      window.cancelAnimationFrame(raf);
      if (layoutRafRef.current !== null) {
        window.cancelAnimationFrame(layoutRafRef.current);
        layoutRafRef.current = null;
      }
      ro.disconnect();
      cyRef.current = null;
    };
  }, []);

  const onCy = (cy: Core) => {
    if (cyRef.current === cy) return;
    cyRef.current = cy;
    cy.removeListener("tap");
    cy.removeListener("dbltap");
    cy.removeListener("mouseover");
    cy.removeListener("mouseout");

    cy.on("tap", "node", (evt: EventObject) => {
      const id = String(evt.target.id());
      const oe = (evt as unknown as { originalEvent?: MouseEvent }).originalEvent;
      if (!id.startsWith("cf:")) {
        fragInspectRef.current(id);
        return;
      }
      if (oe && (oe.altKey || oe.shiftKey)) {
        expandRef.current(id);
        return;
      }
      // Instant single-click focus (no 280ms lag)
      navRef.current(id);
    });

    cy.on("dbltap", "node", (evt: EventObject) => {
      const id = String(evt.target.id());
      if (id.startsWith("cf:")) expandRef.current(id);
    });

    cy.on("tap", "edge", (evt: EventObject) => {
      const d = byIdRef.current.get(String(evt.target.id()));
      if (d) edgeInspectRef.current(d);
    });

    cy.on("tap", (evt: EventObject) => {
      if (evt.target === cy) {
        clearInspectRef.current();
        cy.edges().unselect();
        cy.nodes().unselect();
      }
    });

    cy.on("mouseover", "node", (evt: EventObject) => {
      evt.target.addClass("hover");
      cy.container()?.style.setProperty("cursor", "pointer");
      const id = String(evt.target.id());
      const a = snapRef.current.anchorsById.get(id);
      const f = snapRef.current.fragmentsById.get(id);
      const text = a
        ? `${formatAnchorRef(a)} · Shift+click to expand`
        : f
          ? `${f.label} · click to inspect`
          : id;
      const pos = (evt as unknown as { renderedPosition?: { x: number; y: number } }).renderedPosition ?? { x: 0, y: 0 };
      setTooltip({ x: pos.x, y: pos.y, text });
    });

    cy.on("mouseover", "edge", (evt: EventObject) => {
      evt.target.addClass("hover");
      cy.container()?.style.setProperty("cursor", "pointer");
      const d = byIdRef.current.get(String(evt.target.id()));
      if (!d) return;
      const pos = (evt as unknown as { renderedPosition?: { x: number; y: number } }).renderedPosition ?? { x: 0, y: 0 };
      const merged = d.count > 1 ? ` · ×${d.count}` : "";
      setTooltip({
        x: pos.x,
        y: pos.y,
        text: `${d.type} · ${d.method} · ${Math.round(d.confidence * 100)}%${merged}`,
      });
    });

    cy.on("mouseout", () => {
      cy.elements().removeClass("hover");
      cy.container()?.style.removeProperty("cursor");
      setTooltip(null);
    });

    // Run initial layout once Cytoscape mounts with real container dimensions.
    // Cancellable + guarded: this rAF must never run after unmount/destroy
    // (StrictMode double-mount and fast 2D/3D switches otherwise crash).
    if (layoutRafRef.current !== null) window.cancelAnimationFrame(layoutRafRef.current);
    layoutRafRef.current = window.requestAnimationFrame(() => {
      layoutRafRef.current = null;
      if (cyRef.current === cy && !cy.destroyed()) runLayout(cy, layoutName);
    });
  };

  return (
    <div ref={wrapRef} className="graph-box" style={{ position: "relative" }}>
      <CytoscapeComponent
        elements={elements}
        stylesheet={stylesheet as never}
        style={{ width: "100%", height: "100%" }}
        layout={layoutOptions(layoutName) as never}
        cy={onCy}
      />
      {tooltip && (
        <div
          className="graph-tooltip"
          style={{
            left: `min(${tooltip.x + 14}px, calc(100% - 280px))`,
            top: `min(${tooltip.y + 14}px, calc(100% - 56px))`,
          }}
        >
          {tooltip.text}
        </div>
      )}
    </div>
  );
});
