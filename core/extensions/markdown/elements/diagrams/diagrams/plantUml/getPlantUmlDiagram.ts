import httpCause from "@ext/errorHandlers/logic/httpCause";
import t from "@ext/localization/locale/translate";
import parseError from "@ext/markdown/elements/diagrams/diagrams/plantUml/parseError";
import { requestPlantUmlDiagram } from "@ext/markdown/elements/diagrams/diagrams/plantUml/requestPlantUmlDiagram";
import {
	ExpectedDiagramError,
	isDiagramNetworkError,
	reportDiagramError,
} from "@ext/markdown/elements/diagrams/logic/diagramErrors";

const loadFailedTitle = { titleTemplate: { key: "diagram.error.load-failed", values: {} } };
const renderFailedTitle = { titleTemplate: { key: "diagram.error.render-failed", values: {} } };
const invalidSyntaxTitle = { titleTemplate: { key: "diagram.error.invalid-syntax-title", values: {} } };

const SVG = /<svg[\s>]/i;

// Only the client sees the renderer fail: it may be not deployed, unreachable, or its url may lead to something else.
// The reader gets the usual message; the failure is reported all the same.
const reportRendererFailure = (message: string, cause: Error) =>
	reportDiagramError(new Error(message, { cause }), { type: "Plant-uml", phase: "renderer" });

async function getPlantUmlDiagram(diagramContent: string, diagramRendererUrl: string) {
	try {
		if (!diagramContent) throw new ExpectedDiagramError(t("diagram.error.cannot-get-data"), null, loadFailedTitle);
		if (!diagramRendererUrl)
			throw new ExpectedDiagramError(t("diagram.error.no-diagram-renderer"), null, renderFailedTitle);

		const diagramResponse = await requestPlantUmlDiagram(diagramContent, diagramRendererUrl);

		if (diagramResponse.ok) {
			const svg = await diagramResponse.text();
			if (SVG.test(svg)) return svg;
			const cause = new Error(`content-type: ${diagramResponse.headers?.get("content-type") ?? "<none>"}`);
			reportRendererFailure("PlantUML renderer answered without SVG", cause);
			throw new ExpectedDiagramError(t("diagram.error.renderer-unknown-response"), cause, renderFailedTitle);
		}

		if (diagramResponse.status === 400) {
			// The renderer answers a syntax error with an html page; `parseError` extracts the parser's lines.
			const errorText = parseError(await diagramResponse.text());
			const cause = errorText ? new Error(errorText, { cause: errorText }) : httpCause("POST", diagramResponse);
			throw new ExpectedDiagramError(t("diagram.error.invalid-syntax"), cause, invalidSyntaxTitle);
		}

		if (diagramResponse.status >= 500) {
			const cause = httpCause("POST", diagramResponse);
			reportRendererFailure(`PlantUML renderer returned HTTP ${diagramResponse.status}`, cause);
			if (diagramResponse.status === 500)
				throw new ExpectedDiagramError(t("diagram.error.invalid-syntax"), cause, invalidSyntaxTitle);
			throw new ExpectedDiagramError(t("app.error.something-went-wrong"), cause, renderFailedTitle);
		}

		throw new Error(t("diagram.error.renderer-unknown-response"), { cause: httpCause("POST", diagramResponse) });
	} catch (error) {
		if (!isDiagramNetworkError(error)) {
			reportDiagramError(error, { type: "Plant-uml", phase: "render" });
			throw error;
		}
		if (error.name !== "AbortError") reportRendererFailure("PlantUML renderer request failed", error);
		throw new ExpectedDiagramError(t("diagram.error.no-internet"), error, loadFailedTitle);
	}
}

export default getPlantUmlDiagram;
