import UiLanguage from "@ext/localization/core/model/Language";
import { renderInlineImageWordLayout } from "@ext/markdown/elements/inlineImage/word/inlineImage";
import type { WordRenderContext } from "@ext/wordExport/options/WordTypes";
import type { WordSerializerState } from "@ext/wordExport/WordExportState";
import type { JSONContent } from "@tiptap/core";
import { Paragraph, TextRun } from "docx";

const brokenImage: JSONContent = { type: "inlineImage", attrs: { src: "./missing.png" }, content: [] };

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
