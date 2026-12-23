declare module "react-cytoscapejs" {
  import type { ComponentType, CSSProperties } from "react";
  import type { Core, ElementDefinition, LayoutOptions, Stylesheet } from "cytoscape";

  const CytoscapeComponent: ComponentType<{
    elements: ElementDefinition[];
    stylesheet?: Stylesheet[] | Stylesheet;
    style?: CSSProperties;
    layout?: LayoutOptions | Record<string, unknown>;
    cy?: (cy: Core) => void;
    className?: string;
    id?: string;
  }>;
  export default CytoscapeComponent;
}
