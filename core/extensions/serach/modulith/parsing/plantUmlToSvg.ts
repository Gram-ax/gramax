import { requestPlantUmlDiagram } from "@ext/markdown/elements/diagrams/diagrams/plantUml/requestPlantUmlDiagram";

/**
 * Indexing asks the renderer about every PlantUML diagram of a catalog, one after another, opened or not. A renderer
 * behind a firewall that drops packets never answers, and without a limit each diagram waited for the OS to give up.
 */
export const PLANTUML_INDEX_TIMEOUT_MS = 10_000;

export const plantUmlToSvg = async (diagramContent: string, diagramRendererUrl: string) => {
	const diagramResponse = await requestPlantUmlDiagram(
		diagramContent,
		diagramRendererUrl,
		AbortSignal.timeout(PLANTUML_INDEX_TIMEOUT_MS),
	);
	if (diagramResponse.ok) return diagramResponse.text();

	const errorText = await diagramResponse.text().catch(() => "");
	throw new Error(
		`Failed to convert PlantUML to SVG. Status: ${diagramResponse.status}.${errorText ? ` Response: ${errorText}` : ""}`,
	);
};
