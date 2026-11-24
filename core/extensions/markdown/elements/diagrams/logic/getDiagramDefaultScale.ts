import DiagramType from "../../../../../logic/components/Diagram/DiagramType";

// A Mermaid SVG has width 100% and no intrinsic size, so in the resizer's flex row it falls back to 300px.
const getDiagramDefaultScale = (diagramName: DiagramType, float?: string) =>
	diagramName === DiagramType.mermaid && !float ? "100%" : undefined;

export default getDiagramDefaultScale;
