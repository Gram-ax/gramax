import { getExecutingEnvironment } from "@app/resolveModule/env";
import DiagramType from "@core/components/Diagram/DiagramType";
import { errorWordLayout } from "@ext/wordExport/error";
import getWordResourceManager from "@ext/wordExport/getWordResourceManager";
import { diagramString } from "@ext/wordExport/options/wordExportSettings";
import type { WordBlockChild } from "../../../../../../wordExport/options/WordTypes";
import { WordDiagramRenderer } from "../../../word/WordDiagramRenderer";

export const bpmnWordLayout: WordBlockChild = async ({ tag, addOptions, wordRenderContext }) => {
	const language = wordRenderContext.parserContext.getLanguage();
	const environment = getExecutingEnvironment();
	if (environment === "next" || environment === "cli") {
		return await errorWordLayout(diagramString(language), language);
	}

	const resourceManager = await getWordResourceManager(
		addOptions,
		wordRenderContext.parserContext,
		wordRenderContext.resourceManager,
	);

	return await WordDiagramRenderer.renderSimpleDiagram(tag, addOptions, DiagramType.bpmn, resourceManager, language);
};
