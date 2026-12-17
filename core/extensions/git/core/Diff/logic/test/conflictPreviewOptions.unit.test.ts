import { conflictPreviewCompareOptions } from "@ext/git/core/Diff/logic/conflicts/previewCompareOptions";
import normalizeForDiff from "@ext/git/core/Diff/logic/normalizeForDiff";
import { DiffExtension } from "@gaurussel/tiptap-diff-utility";
import { Editor, Node } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";

const Paragraph = Node.create({
	name: "paragraph",
	group: "block",
	content: "inline*",
	parseHTML: () => [{ tag: "p" }],
	renderHTML: () => ["p", 0],
});

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

/** The texts the preview highlights as new, in order — what a reader actually sees marked. */
const highlighted = (baseline: string, current: string): string[] => {
	const editor = new Editor({
		extensions: [
			Document,
			Paragraph,
			Text,
			DiffExtension.configure({
				...conflictPreviewCompareOptions(),
				baseline: { type: "doc", content: [paragraph(baseline)] },
				debounceMs: 0,
				enabled: true,
				mode: "additions",
			}),
		],
		content: { type: "doc", content: [paragraph(current)] },
	});

	const insertions = [...editor.view.dom.querySelectorAll('[role="insertion"]')].map(
		(node) => node.textContent ?? "",
	);
	editor.destroy();
	return insertions;
};

const markup = (baseline: string, current: string, mode: "additions" | "unified"): string => {
	const editor = new Editor({
		extensions: [
			Document,
			Paragraph,
			Text,
			DiffExtension.configure({
				...conflictPreviewCompareOptions(),
				baseline: { type: "doc", content: [paragraph(baseline)] },
				debounceMs: 0,
				enabled: true,
				mode,
			}),
		],
		content: { type: "doc", content: [paragraph(current)] },
	});

	const html = editor.view.dom.innerHTML;
	editor.destroy();
	return html;
};

const SENTENCE = "Каталог собирается из папок и статей, порядок задаётся в файле навигации.";

describe("the conflict preview", () => {
	test("marks a rewritten sentence as one change", () => {
		const rewritten = "Каталог собирается из директорий и документов, порядок берётся из навигации.";

		expect(highlighted(SENTENCE, rewritten)).toEqual(["директорий и документов, порядок берётся из "]);
	});

	test("marks a version with nothing in common whole", () => {
		const other = "Импорт из Confluence переносит вложения вместе со страницами.";

		expect(highlighted(SENTENCE, other)).toEqual([other.replace(/\.$/, "")]);
	});

	// Unpaired, the arriving version carried no mark at all: the reader saw the old text struck out and
	// the new one as plain prose. Paired, the old text is a deletion the preview collapses behind a
	// marker, and the new one is marked as what takes its place.
	test("marks a version with nothing in common as the one that takes the old one's place", () => {
		const other = "Импорт из Confluence переносит вложения вместе со страницами.";

		const html = markup(SENTENCE, other, "unified");

		expect(html).toContain("diff-inline-replaced");
		expect(html).toContain("diff-inline-deleted");
	});

	test("keeps a single edited word to itself", () => {
		const edited = "Каталог собирается из папок и статей, порядок задаётся в файле настроек.";

		expect(highlighted(SENTENCE, edited)).toEqual(["настроек"]);
	});

	test("normalizes runtime mark attributes via normalizeForDiff", () => {
		expect(conflictPreviewCompareOptions().normalize).toBe(normalizeForDiff);
	});
});
