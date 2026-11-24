import { FLOWCHART_TYPES, type FlowchartModel, readFlowchartModel } from "../flowchart/getFlowchartModel";
import renderFlowchartSvg from "../flowchart/renderFlowchartSvg";
import { readGanttModel } from "../gantt/getGanttModel";
import renderGanttSvg from "../gantt/renderGanttSvg";
import { readSequenceModel } from "../sequence/getSequenceModel";
import renderSequenceSvg from "../sequence/renderSequenceSvg";
import type { NativeDiagram } from "./NativeDiagram";

const gantt: NativeDiagram<NonNullable<ReturnType<typeof readGanttModel>>> = {
	type: "gantt",
	getModel: readGanttModel,
	render: renderGanttSvg,
};

const flowcharts = FLOWCHART_TYPES.map(
	(type): NativeDiagram<FlowchartModel> => ({ type, getModel: readFlowchartModel, render: renderFlowchartSvg }),
);

const sequence: NativeDiagram<NonNullable<ReturnType<typeof readSequenceModel>>> = {
	type: "sequence",
	getModel: readSequenceModel,
	render: renderSequenceSvg,
};

// The mermaid types Gramax draws itself; every other type, and what an engine leaves, is drawn by mermaid.
const NATIVE_DIAGRAMS: readonly NativeDiagram[] = [gantt, ...flowcharts, sequence];

export default NATIVE_DIAGRAMS;
