import UiLanguage from "@ext/localization/core/model/Language";
import type { Tag } from "@ext/markdown/core/render/logic/Markdoc";
import { renderInlineImageWordLayout } from "@ext/markdown/elements/inlineImage/word/inlineImage";
import type { WordRenderContext } from "@ext/wordExport/options/WordTypes";
import type { WordSerializerState } from "@ext/wordExport/WordExportState";
import { Paragraph, TextRun } from "docx";

const brokenImage = { name: "inlineImage", attributes: { src: "./missing.png" }, children: [] } as unknown as Tag;

const wordRenderContext = {
	parserContext: { getLanguage: () => UiLanguage.ru },
	resourceManager: undefined,
} as unknown as WordRenderContext;

describe("DOCX inline image that fails to render", () => {
	test("stays a run of its line, not a paragraph nested in it", async () => {
		const children = await renderInlineImageWordLayout({
			state: undefined as unknown as WordSerializerState,
			tag: brokenImage,
			addOptions: undefined,
			wordRenderContext,
		});

		expect(children).toHaveLength(1);
		expect(children[0]).toBeInstanceOf(TextRun);
		expect(children[0]).not.toBeInstanceOf(Paragraph);
	});
});
