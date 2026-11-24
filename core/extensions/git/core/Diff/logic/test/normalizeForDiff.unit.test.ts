import compareDocuments from "@ext/git/core/Diff/logic/compareDocuments";
import normalizeForDiff from "@ext/git/core/Diff/logic/normalizeForDiff";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import { AppSettings } from "@ext/settings/levels/app-settings";
import type { JSONContent } from "@tiptap/core";

const schema = getSchema();
const OPTIONS = {
	minSimilarity: AppSettings.contentCompare.minSimilarity.default,
	sensitivity: AppSettings.contentCompare.sensitivity.default,
	minMatchLength: AppSettings.contentCompare.minMatchLength.default,
};

const cell = (text: string, colwidth: number[] | null): JSONContent => ({
	type: "tableCell",
	attrs: { colwidth },
	content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const table = (headerWidth: number[] | null, bodyWidth: number[] | null): JSONContent => ({
	type: "doc",
	content: [
		{
			type: "table",
			content: [
				{ type: "tableRow", content: [cell("Элемент", headerWidth), cell("Блочный узел", null)] },
				{ type: "tableRow", content: [cell("Ссылка", bodyWidth), cell("Нет", null)] },
				{ type: "tableRow", content: [cell("Примечание", bodyWidth), cell("Да", null)] },
			],
		},
	],
});

describe("normalizeForDiff", () => {
	const options = { ...OPTIONS, normalize: normalizeForDiff };

	it("ignores a column width the table plugin copied into body rows", () => {
		expect(compareDocuments(table([180], null), table([180], [180]), schema, options)).toEqual([]);
	});

	it("still reports a changed header width, the one markdown keeps", () => {
		expect(compareDocuments(table([180], [180]), table([240], [240]), schema, options)).not.toEqual([]);
	});
});
