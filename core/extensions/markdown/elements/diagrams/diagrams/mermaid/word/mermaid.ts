import DiagramType from "@core/components/Diagram/DiagramType";
import { getCodeBlock } from "@ext/markdown/elements/codeBlockLowlight/word";
import isMermaidExportedAsSource from "@ext/markdown/elements/diagrams/diagrams/mermaid/isMermaidExportedAsSource";
import { reportDiagramError } from "@ext/markdown/elements/diagrams/logic/diagramErrors";
import { errorWordLayout } from "@ext/wordExport/error";
import getWordResourceManager from "@ext/wordExport/getWordResourceManager";
import { diagramString } from "@ext/wordExport/options/wordExportSettings";
import type { WordBlockChild } from "../../../../../../wordExport/options/WordTypes";
import { WordDiagramRenderer } from "../../../word/WordDiagramRenderer";

export const mermaidWordLayout: WordBlockChild = async ({ tag, addOptions, wordRenderContext }) => {
	const resourceManager = await getWordResourceManager(addOptions, wordRenderContext);
	if (isMermaidExportedAsSource()) {
		try {
			return await getCodeBlock(
				await WordDiagramRenderer.getDiagramContent(tag, resourceManager),
				undefined,
				addOptions,
			);
		} catch (error) {
			reportDiagramError(error, { type: DiagramType.mermaid, phase: "word-export" });
			const language = wordRenderContext.parserContext.getLanguage();
			return errorWordLayout(diagramString(language), language);
		}
	}

	return await WordDiagramRenderer.renderSimpleDiagram(
		tag,
		addOptions,
		DiagramType.mermaid,
		resourceManager,
		wordRenderContext.parserContext.getLanguage(),
	);
};
