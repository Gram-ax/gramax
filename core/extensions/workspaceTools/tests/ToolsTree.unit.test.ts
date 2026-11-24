import type { Article } from "@core/FileStructue/Article/Article";
import {
	buildToolsTree,
	plainText,
	readToolContent,
	type ToolsTreeChange,
	type ToolsTreeSource,
} from "../logic/ToolsTree";
import type { ToolsTreeNode } from "../model/types";

const tool = (path: string, title: string, hasContent = true): ToolsTreeSource => {
	const segments = path.split("/");
	const isFolder = segments[segments.length - 1] === "_index.md";
	const id = isFolder ? segments[segments.length - 2] : segments[segments.length - 1].replace(/\.md$/, "");
	return { id, path, title, hasContent, description: "", isFolder, children: [] };
};

const folder = (path: string, title: string, children: ToolsTreeSource[]): ToolsTreeSource => ({
	...tool(path, title, false),
	children,
});

const change = (path: string, title: string, parentId: string | null, hasContent = true): ToolsTreeChange => {
	const { children: _, ...source } = tool(path, title, hasContent);
	return { ...source, parentId };
};

/** `title` for a tool, `title*` for one that can be chosen, `[...]` for its children. */
const outline = (nodes: ToolsTreeNode[]): unknown[] =>
	nodes.map((node) =>
		node.children.length ? [node.title, outline(node.children)] : `${node.title}${node.selectable ? "*" : ""}`,
	);

const published = () => [
	folder("fragments/legal/_index.md", "Legal", [
		tool("fragments/legal/req.md", "Requisites"),
		tool("fragments/legal/disclaimer.md", "Disclaimer"),
	]),
	tool("fragments/empty.md", "Empty", false),
	tool("fragments/support.md", "Support"),
];

const build = (changed: ToolsTreeChange[] = [], deleted: string[] = []) =>
	outline(buildToolsTree(published(), { changed, deleted }));

describe("The tree of a group", () => {
	test("is the published tree when the working tree changed nothing; a folder or an empty tool cannot be chosen", () => {
		expect(build()).toEqual([["Legal", ["Requisites*", "Disclaimer*"]], "Empty", "Support*"]);
		expect(buildToolsTree(published(), { changed: [], deleted: [] })[0]).toMatchObject({
			id: "legal",
			description: "",
			selectable: false,
		});
	});

	test("shows a changed tool with its new title, where it was", () => {
		expect(build([change("fragments/legal/req.md", "Requisites, edited", "legal")])).toEqual([
			["Legal", ["Requisites, edited*", "Disclaimer*"]],
			"Empty",
			"Support*",
		]);
	});

	test("lets an empty tool be chosen once it has text", () => {
		expect(build([change("fragments/empty.md", "Empty", null)])).toEqual([
			["Legal", ["Requisites*", "Disclaimer*"]],
			"Empty*",
			"Support*",
		]);
	});

	test("adds a new tool to the folder it was created in", () => {
		expect(build([change("fragments/legal/fresh.md", "Fresh", "legal")])).toEqual([
			["Legal", ["Requisites*", "Disclaimer*", "Fresh*"]],
			"Empty",
			"Support*",
		]);
	});

	test("adds a new folder with its tools, whatever order they come in", () => {
		expect(
			build([
				change("fragments/misc/note.md", "Note", "misc"),
				change("fragments/misc/_index.md", "Misc", null, false),
			]),
		).toEqual([["Legal", ["Requisites*", "Disclaimer*"]], "Empty", "Support*", ["Misc", ["Note*"]]]);
	});

	test("drops a deleted tool", () => {
		expect(build([], ["fragments/legal/disclaimer.md"])).toEqual([["Legal", ["Requisites*"]], "Empty", "Support*"]);
	});

	test("moves a tool as a deletion and an addition", () => {
		expect(
			build([change("fragments/disclaimer.md", "Disclaimer", null)], ["fragments/legal/disclaimer.md"]),
		).toEqual([["Legal", ["Requisites*"]], "Empty", "Support*", "Disclaimer*"]);
		expect(build([change("fragments/legal/support.md", "Support", "legal")], ["fragments/support.md"])).toEqual([
			["Legal", ["Requisites*", "Disclaimer*", "Support*"]],
			"Empty",
		]);
	});

	test("changes only the tool at the changed path when two tools share an id", () => {
		const twins = [
			folder("fragments/legal/_index.md", "Legal", [tool("fragments/legal/dup.md", "Legal twin")]),
			tool("fragments/dup.md", "Root twin"),
		];

		const tree = buildToolsTree(twins, {
			changed: [change("fragments/dup.md", "Root twin, edited", null)],
			deleted: [],
		});

		expect(outline(tree)).toEqual([["Legal", ["Legal twin*"]], "Root twin, edited*"]);
	});

	test("puts a tool whose folder is gone into the group itself", () => {
		expect(build([change("fragments/gone/orphan.md", "Orphan", "gone")])).toEqual([
			["Legal", ["Requisites*", "Disclaimer*"]],
			"Empty",
			"Support*",
			"Orphan*",
		]);
	});

	test("keeps the tools of a folder whose own file was deleted", () => {
		expect(build([], ["fragments/legal/_index.md"])).toEqual(["Requisites*", "Disclaimer*", "Empty", "Support*"]);
	});

	test("is the working tree alone when nothing is published", () => {
		const tree = buildToolsTree([], { changed: [change("fragments/first.md", "First", null)], deleted: [] });
		expect(outline(tree)).toEqual(["First*"]);
	});

	test("describes a tool by its text without markup", () => {
		const [node] = buildToolsTree([{ ...tool("fragments/req.md", "Requisites"), description: "Tax id" }], {
			changed: [],
			deleted: [],
		});
		expect(node.description).toBe("Tax id");
		expect(plainText('# Title\n\n**Bold** and [a link](https://x.y) <note type="info">inside</note> `code`')).toBe(
			"Title Bold and a link inside code",
		);
	});
});

describe("The text of a tool", () => {
	const article = (content: string | null) =>
		({ hasContent: () => content !== null, getContent: async () => content }) as unknown as Article;

	test("leaves the syntax of Gramax out of the description", () => {
		const markup = [
			"[drawio:./scheme.svg]",
			":::note:Важно",
			"Текст заметки",
			":::",
			'{% table header="row" %}',
			"[fragment:legal]",
			"[tabs]",
			"Вкладка",
			"[/tabs]",
		].join("\n");

		expect(plainText(markup)).toBe("Текст заметки Вкладка");
	});

	test("keeps a task item and a link label in the description", () => {
		expect(plainText("[x] done\n\nsee [docs](https://x.y)")).toBe("[x] done see docs");
	});

	test("is content for a tool that holds nothing but an image or a video, with no text to describe it", async () => {
		for (const markup of ["![](./logo.png)", '<video src="a.mp4"></video>']) {
			expect(await readToolContent(article(markup))).toEqual({ hasContent: true, description: "" });
		}
	});

	test("is empty for a tool that holds nothing, or only blanks", async () => {
		const empty = { hasContent: false, description: "" };
		expect(await readToolContent(article(null))).toEqual(empty);
		expect(await readToolContent(article(" \n\t"))).toEqual(empty);
	});

	test("is empty for a tool that cannot be read", async () => {
		const unreadable = { hasContent: () => true, getContent: async () => Promise.reject(new Error("io")) };
		expect(await readToolContent(unreadable as unknown as Article)).toEqual({ hasContent: false, description: "" });
	});
});
