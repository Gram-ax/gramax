import t from "@ext/localization/locale/translate";
import BpmnRenderError, { classifyBpmnError } from "@ext/markdown/elements/diagrams/diagrams/bpmn/bpmnRenderError";
import getBoundsFromModel, { type Bounds } from "@ext/markdown/elements/diagrams/diagrams/bpmn/getBoundsFromModel";
import installSvgDomShim from "@ext/markdown/elements/diagrams/diagrams/bpmn/svgDomShim";
import { reportDiagramError, toAuthorFacingError } from "@ext/markdown/elements/diagrams/logic/diagramErrors";

/** Палитра аргументом, не через CSS: при растеризации в PDF и DOCX `var(--token)` даёт чёрное. */
export interface BpmnPalette {
	stroke: string;
	fill: string;
	label: string;
}

export const DEFAULT_BPMN_PALETTE: BpmnPalette = {
	stroke: "#22242a",
	fill: "#ffffff",
	label: "#22242a",
};

const withCanvasSize = (svg: string, bounds: Bounds): string => {
	const viewBox = `${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`;
	return svg
		.replace(/(<svg[^>]*?)\swidth="[^"]*"/, `$1 width="${bounds.width}"`)
		.replace(/(<svg[^>]*?)\sheight="[^"]*"/, `$1 height="${bounds.height}"`)
		.replace(/(<svg[^>]*?)\sviewBox="[^"]*"/, `$1 viewBox="${viewBox}"`);
};

const getBpmnDiagram = async (diagramContent: string, palette: BpmnPalette = DEFAULT_BPMN_PALETTE): Promise<string> => {
	try {
		if (!diagramContent) throw new BpmnRenderError("no-content", t("diagram.error.cannot-get-data"));

		if (typeof document === "undefined")
			throw new BpmnRenderError(
				"dom-unavailable",
				t("diagram.error.cannot-get-data"),
				new Error("bpmn: DOM is unavailable"),
			);

		installSvgDomShim();

		const { default: Viewer } = await import("bpmn-js/lib/Viewer");

		const container = document.createElement("div");
		document.body.appendChild(container);
		const viewer = new Viewer({
			container,
			bpmnRenderer: {
				defaultStrokeColor: palette.stroke,
				defaultFillColor: palette.fill,
				defaultLabelColor: palette.label,
			},
		});

		try {
			try {
				await viewer.importXML(diagramContent);
			} catch (error) {
				throw classifyBpmnError(error);
			}
			const { svg } = await viewer.saveSVG();
			const bounds = getBoundsFromModel(viewer.get("elementRegistry"));
			return bounds ? withCanvasSize(svg, bounds) : svg;
		} finally {
			viewer.destroy();
			container.remove();
		}
	} catch (error) {
		reportDiagramError(error, { type: "Bpmn", phase: "render" });
		throw toAuthorFacingError(error);
	}
};

export default getBpmnDiagram;
