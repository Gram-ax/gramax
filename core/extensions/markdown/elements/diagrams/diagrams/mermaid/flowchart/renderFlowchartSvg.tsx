import dagre from "@dynamicImports/dagre";
import ReactDOMServer from "react-dom/server";
import createMeasureText from "../../kit/measureText";
import FlowchartSvg from "./FlowchartSvg";
import type { FlowchartModel } from "./getFlowchartModel";
import layoutFlowchart from "./layoutFlowchart";

const renderFlowchartSvg = async (model: FlowchartModel) =>
	ReactDOMServer.renderToStaticMarkup(
		<FlowchartSvg layout={layoutFlowchart(model, createMeasureText(), await dagre())} />,
	);

export default renderFlowchartSvg;
