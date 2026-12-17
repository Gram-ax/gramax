import getExtensions from "@ext/markdown/core/edit/logic/getExtensions";
import Comment from "@ext/markdown/elements/comment/edit/model/comment";
import CopyArticles from "@ext/markdown/elements/copyArticles/copyArticles";
import { copy } from "@ext/markdown/elements/copyArticles/handlers/copy";
import { collectCopyFragmentHandlers } from "@ext/markdown/elements/copyArticles/handlers/copyFragmentHandler";
import { Editor, type JSONContent } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import { CellSelection } from "prosemirror-tables";

// «Paste and Match Style» (WKWebView `pasteAsPlainText:`, Chromium PasteAndMatchStyle, Firefox Cmd+Shift+V)
// dispatches a paste event whose clipboardData carries text/plain and nothing else.
const pasteEvent = (data: Record<string, string>) => {
	const event = new Event("paste", { bubbles: true, cancelable: true });
	Object.defineProperty(event, "clipboardData", {
		value: {
			types: Object.keys(data),
			files: [] as File[],
			items: Object.keys(data).map((type) => ({ kind: "string", type })),
			getData: (type: string) => data[type] ?? "",
		},
	});
	return event;
};

const paragraph = (text?: string): JSONContent => ({
	type: "paragraph",
	...(text ? { content: [{ type: "text", text }] } : {}),
});
const table = (rows: string[][]): JSONContent => ({
	type: "table",
	content: rows.map((row) => ({
		type: "tableRow",
		content: row.map((cell) => ({ type: "tableCell", content: [paragraph(cell)] })),
	})),
});

let editor: Editor;

const open = (...content: JSONContent[]) => {
	editor = new Editor({
		element: document.createElement("div"),
		content: { type: "doc", content },
		extensions: [...getExtensions(), Comment, Document, CopyArticles],
	});
};

afterEach(() => editor?.destroy());

const pastePlainText = (text: string) => editor.view.dom.dispatchEvent(pasteEvent({ "text/plain": text }));

const tables = () => {
	const found: string[][][] = [];
	editor.state.doc.descendants((node) => {
		if (node.type.name !== "table") return;
		const rows: string[][] = [];
		node.forEach((row) => {
			const cells: string[] = [];
			row.forEach((cell) => cells.push(cell.textContent));
			rows.push(cells);
		});
		found.push(rows);
		return false;
	});
	return found;
};

const paragraphs = () => {
	const texts: string[] = [];
	editor.state.doc.forEach((node) => {
		if (node.type.name === "paragraph") texts.push(node.textContent);
	});
	return texts;
};

describe("plain-text paste of a table", () => {
	test("tab-separated rows from a spreadsheet or a web page become a table, not tab-aligned paragraphs", () => {
		open(paragraph("Title"), paragraph());
		editor.commands.setTextSelection(editor.state.doc.content.size - 1);

		pastePlainText("Name\tAge\r\nAnna\t30\r\nBoris\t\r\n");

		expect(tables()).toEqual([
			[
				["Name", "Age"],
				["Anna", "30"],
				["Boris", ""],
			],
		]);
		expect(paragraphs().some((text) => text.includes("\t"))).toBe(false);
	});

	test("a table copied from the editor comes back as a table through the plain-text paste", () => {
		open(
			paragraph("Title"),
			table([
				["Name", "Note"],
				["Anna", "two\tcolumns"],
			]),
			paragraph(),
		);
		let tablePos = -1;
		editor.state.doc.forEach((node, offset) => {
			if (node.type.name === "table") tablePos = offset;
		});
		const tableNode = editor.state.doc.nodeAt(tablePos);
		const firstCell = tablePos + 2;
		const lastCell = tablePos + 1 + tableNode.content.size - tableNode.lastChild.lastChild.nodeSize - 1;
		editor.view.dispatch(editor.state.tr.setSelection(CellSelection.create(editor.state.doc, firstCell, lastCell)));

		const range = document.createRange();
		range.selectNodeContents(editor.view.dom);
		jest.spyOn(window, "getSelection").mockReturnValue({ getRangeAt: () => range } as unknown as Selection);
		const clipboard = new Map<string, string>();
		copy(
			editor.view,
			{ clipboardData: { setData: (type: string, value: string) => clipboard.set(type, value) } } as never,
			{ logicPath: "" } as never,
			{ getBuffer: () => undefined } as never,
			{ fragmentHandlers: collectCopyFragmentHandlers(editor) },
		);
		jest.restoreAllMocks();
		expect(clipboard.get("text/plain")).toBe('Name\tNote\nAnna\t"two\tcolumns"');

		editor.commands.setTextSelection(editor.state.doc.content.size - 1);
		pastePlainText(clipboard.get("text/plain"));

		expect(tables()).toEqual([
			[
				["Name", "Note"],
				["Anna", "two\tcolumns"],
			],
			[
				["Name", "Note"],
				["Anna", "two\tcolumns"],
			],
		]);
	});

	test("pasted inside a table, the rows fill the cells from the cursor instead of nesting a table", () => {
		open(
			paragraph("Title"),
			table([
				["a", "b"],
				["c", "d"],
			]),
			paragraph(),
		);
		editor.commands.setTextSelection(editor.state.doc.firstChild.nodeSize + 4);

		pastePlainText("1\t2\n3\t4");

		expect(tables()).toEqual([
			[
				["1", "2"],
				["3", "4"],
			],
		]);
	});

	test("a markdown table in plain text is still parsed as markdown", async () => {
		open(paragraph("Title"), paragraph());
		editor.commands.setTextSelection(editor.state.doc.content.size - 1);

		pastePlainText("| Name | Age |\n| --- | --- |\n| Anna | 30 |");
		await new Promise((resolve) => setTimeout(resolve, 100));

		expect(tables()).toEqual([
			[
				["Name", "Age"],
				["Anna", "30"],
			],
		]);
	});

	test("a regular paste that also carries text/html is left to the HTML", () => {
		open(paragraph("Title"), paragraph());
		editor.commands.setTextSelection(editor.state.doc.content.size - 1);

		editor.view.dom.dispatchEvent(pasteEvent({ "text/plain": "a\tb\nc\td", "text/html": "<p>a b</p><p>c d</p>" }));

		expect(tables()).toEqual([]);
		expect(paragraphs()).toEqual(["Title", "a b", "c d"]);
	});

	test.each([
		["tab-indented code", "\tconst a = 1;\n\tconst b = 2;"],
		["a single line", "Name\tAge"],
		["rows of different width", "a\tb\nc"],
		["no tabs at all", "first\nsecond"],
	])("%s stays plain text", (_, text) => {
		open(paragraph("Title"), paragraph());
		editor.commands.setTextSelection(editor.state.doc.content.size - 1);

		pastePlainText(text);

		expect(tables()).toEqual([]);
	});
});
