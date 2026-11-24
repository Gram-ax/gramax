import DiagramType from "@core/components/Diagram/DiagramType";
import { getCodeBlock } from "@ext/markdown/elements/codeBlockLowlight/word";
import { isSaltMockup } from "@ext/markdown/elements/diagrams/diagrams/salt/isSaltSource";
import { reportDiagramError } from "@ext/markdown/elements/diagrams/logic/diagramErrors";
import { errorWordLayout } from "@ext/wordExport/error";
import getWordResourceManager from "@ext/wordExport/getWordResourceManager";
import { diagramString } from "@ext/wordExport/options/wordExportSettings";
import type { WordBlockChild } from "../../../../../../wordExport/options/WordTypes";
import { WordDiagramRenderer } from "../../../word/WordDiagramRenderer";

export const plantUMLWordLayout: WordBlockChild = async ({ tag, addOptions, wordRenderContext }) => {
	const resourceManager = await getWordResourceManager(addOptions, wordRenderContext);

	// A file that cannot be read is not Salt: the diagram below reports it as any diagram does. A mockup goes as its
	// source; a flow of screens the diagram service still draws, so it stays the picture it was.
	const source = await WordDiagramRenderer.getDiagramContent(tag, resourceManager).catch((error) => {
		reportDiagramError(error, { type: DiagramType["plant-uml"], phase: "word-export" });
		return null;
	});
	if (isSaltMockup(source)) {
		try {
			return await getCodeBlock(source, undefined, addOptions);
		} catch (error) {
			reportDiagramError(error, { type: DiagramType.salt, phase: "word-export" });
			const language = wordRenderContext.parserContext.getLanguage();
			return errorWordLayout(diagramString(language), language);
		}
	}

	return await WordDiagramRenderer.renderSimpleDiagram(
		tag,
		addOptions,
		DiagramType["plant-uml"],
		resourceManager,
		wordRenderContext.parserContext.getLanguage(),
		wordRenderContext.parserContext.getDiagramRendererServerUrl(),
	);
};
