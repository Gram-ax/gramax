import t from "@ext/localization/locale/translate";
import {
	ExpectedDiagramError,
	reportDiagramError,
	toAuthorFacingError,
} from "@ext/markdown/elements/diagrams/logic/diagramErrors";
import { feature } from "@ext/toggleFeatures/features";
import type { Mermaid } from "mermaid";
import classifyMermaidError from "./mermaidRenderError";
import type { NativeDiagram } from "./native/NativeDiagram";
import NATIVE_DIAGRAMS from "./native/nativeDiagrams";
import readNativeDiagram from "./native/readNativeDiagram";
import withMermaid from "./withMermaid";

const getMermaidDiagram = async (diagramContent: string) => {
	if (!diagramContent)
		throw new ExpectedDiagramError(t("diagram.error.cannot-get-data"), null, {
			titleTemplate: { key: "diagram.error.load-failed", values: {} },
		});

	try {
		const native = feature("native-diagrams") && (await readNative(diagramContent));
		const svg = native && (await renderNative(native.engine, native.model));
		return svg || (await withMermaid((mermaid) => renderMermaid(mermaid, diagramContent)));
	} catch (error) {
		const failure = classifyMermaidError(error);
		reportDiagramError(failure, { type: "Mermaid", phase: "render" });
		throw toAuthorFacingError(failure);
	}
};

// The code parsed, so a failure here is ours, not the author's: the diagram falls back to mermaid.
const renderNative = async (engine: NativeDiagram, model: unknown) => {
	try {
		return await engine.render(model, createDiagramId());
	} catch (error) {
		reportDiagramError(error, { type: "Mermaid", phase: `native-${engine.type}-render` });
		return null;
	}
};

const createDiagramId = () => `mermaidGraph-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

const readNative = (diagramContent: string) =>
	withMermaid((mermaid) => readNativeDiagram(mermaid, diagramContent, NATIVE_DIAGRAMS));

const renderMermaid = async (mermaid: Mermaid, diagramContent: string) => {
	const diagramId = createDiagramId();
	const diagramRenderContainer = document.createElement("div");
	document.body.appendChild(diagramRenderContainer);

	try {
		const { svg } = await mermaid.render(diagramId, diagramContent, diagramRenderContainer);
		return svg;
	} finally {
		diagramRenderContainer.remove();
	}
};

export default getMermaidDiagram;
