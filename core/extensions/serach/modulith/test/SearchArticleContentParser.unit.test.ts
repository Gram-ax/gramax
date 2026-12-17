import { initBackendModules } from "@app/resolveModule/backend";
import DiagramType from "@core/components/Diagram/DiagramType";
import type Path from "@core/FileProvider/Path/Path";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type { FragmentReference } from "@ext/markdown/elements/fragment/edit/model/types";
import * as extractTextsMermaidModule from "@ext/serach/modulith/parsing/extractTextsMermaid";
import * as plantUmlToSvgModule from "@ext/serach/modulith/parsing/plantUmlToSvg";
import RemoteSearchArticleContentParser from "@ext/serach/modulith/parsing/RemoteSearchArticleContentParser";
import SearchArticleContentParser from "@ext/serach/modulith/parsing/SearchArticleContentParser";
import type { SearchFragment } from "@ext/serach/modulith/parsing/SearchArticleContentParserJSONBase";
import type { SearchArticleItems } from "@ext/serach/modulith/SearchArticle";
import { afterEach, beforeAll, describe, expect, it, jest } from "@jest/globals";
import type { JSONContent } from "@tiptap/core";
import { SemVer } from "semver";
import testModel1 from "./testModel1.json";
import testModel1Expected from "./testModel1Expected.json";
import testModel2 from "./testModel2.json";
import testModel2Expected from "./testModel2Expected.json";
import testModel3 from "./testModel3.json";
import testModel3Expected from "./testModel3Expected.json";

type HierarchicalText = { type: "text"; text: string };
type HierarchicalBlock = {
	type: "block";
	title: string;
	metadata?: Record<string, unknown>;
	items: HierarchicalItem[];
};
type HierarchicalItem = HierarchicalText | HierarchicalBlock;

const toHierarchical = (result: SearchArticleItems): HierarchicalItem[] => {
	const byParent = new Map<string, (typeof result.entries)[number][]>();
	for (const entry of result.entries) {
		if (entry.parentId === undefined) continue;
		const list = byParent.get(entry.parentId);
		if (list) list.push(entry);
		else byParent.set(entry.parentId, [entry]);
	}

	const buildItems = (parentId: string): HierarchicalItem[] =>
		(byParent.get(parentId) ?? []).map((entry) => {
			if (!entry.isTitle) return { type: "text", text: entry.text };
			const block: HierarchicalBlock = { type: "block", title: entry.text, items: buildItems(entry.id) };
			if (entry.metadata !== undefined) block.metadata = entry.metadata as Record<string, unknown>;
			return block;
		});

	return buildItems(result.rootId);
};

beforeAll(async () => {
	await initBackendModules();
});

const getFragmentItems = ({ id }: FragmentReference) => {
	throw new Error(`getFragmentItems attempt, id: ${id}`);
};

const getPropertyValue = (id: string) => {
	throw new Error(`getPropertyValue attempt, id: ${id}`);
};

const getLinkId = (path: Path) => {
	throw new Error(`getLinkId attempt, id: ${path.toString()}`);
};

afterEach(() => {
	jest.restoreAllMocks();
});

describe("SearchArticleContentParser", () => {
	it("test testModel1", async () => {
		const actual = await new SearchArticleContentParser({
			items: testModel1.content,
			getFragmentItems,
			getPropertyValue,
			getLinkId,
			lang: "none",
			articleId: "test-1",
			title: "",
		}).parse();
		expect(toHierarchical(actual)).toEqual(testModel1Expected);
	});

	it("test testModel2", async () => {
		const actual = await new SearchArticleContentParser({
			items: testModel2.content,
			getFragmentItems,
			getPropertyValue,
			getLinkId,
			lang: "none",
			articleId: "test-2",
			title: "",
		}).parse();
		expect(toHierarchical(actual)).toEqual(testModel2Expected);
	});

	it("test testModel3", async () => {
		const actual = await new SearchArticleContentParser({
			items: testModel3.content,
			getFragmentItems,
			getPropertyValue,
			getLinkId,
			lang: "none",
			articleId: "test-3",
			title: "",
		}).parse();
		expect(toHierarchical(actual)).toEqual(testModel3Expected);
	});

	it("indexes every scenario step under its title", async () => {
		const step = (id: string, title: string, text: string): JSONContent => ({
			type: "step",
			attrs: { id, title, choices: [] },
			content: [{ type: "paragraph", content: [{ type: "text", text }] }],
		});
		const actual = await new SearchArticleContentParser({
			items: [
				{
					type: "scenario",
					content: [step("card", "Card type", "Ask which card"), step("theft", "Theft", "Call the police")],
				},
			],
			getFragmentItems,
			getPropertyValue,
			getLinkId,
			lang: "none",
			articleId: "test-scenario",
			title: "",
		}).parse();
		expect(toHierarchical(actual)).toEqual([
			{ type: "block", title: "Card type", items: [{ type: "text", text: "Ask which card" }] },
			{ type: "block", title: "Theft", items: [{ type: "text", text: "Call the police" }] },
		]);
	});

	it("indexes mermaid as diagram item", async () => {
		jest.spyOn(extractTextsMermaidModule, "extractTextsMermaid").mockResolvedValue(["Search", "Done"]);
		const content: JSONContent[] = [
			{
				type: "diagrams",
				attrs: {
					diagramName: DiagramType.mermaid,
					content: "graph TD\n  A[Search] --> B[Done]",
					title: "Flow",
				},
			},
		];
		const actual = await new SearchArticleContentParser({
			items: content,
			getFragmentItems,
			getPropertyValue,
			getLinkId,
			lang: "none",
			articleId: "test-mermaid",
			title: "",
		}).parse();
		expect(toHierarchical(actual)).toEqual([
			{
				type: "block",
				title: "Flow",
				metadata: { type: "diagram", diagramType: DiagramType.mermaid },
				items: [
					{ type: "text", text: "Search" },
					{ type: "text", text: "Done" },
				],
			},
		]);
	});

	it("keeps indexing the article when mermaid parser rejects the diagram type", async () => {
		const paragraph = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });
		const content: JSONContent[] = [
			paragraph("Before"),
			{
				type: "diagrams",
				attrs: {
					diagramName: DiagramType.mermaid,
					content: 'C4Container\n  title System\n  Person(user, "User")',
					title: "Containers",
				},
			},
			paragraph("After"),
		];
		const actual = await new SearchArticleContentParser({
			items: content,
			getFragmentItems,
			getPropertyValue,
			getLinkId,
			lang: "none",
			articleId: "test-mermaid-c4",
			title: "",
		}).parse();
		expect(toHierarchical(actual)).toEqual([
			{ type: "text", text: "Before" },
			{ type: "text", text: "After" },
		]);
	});

	it("loads mermaid definition from attrs.src via getDiagramFileText when content absent", async () => {
		const loadSpy = jest.spyOn(extractTextsMermaidModule, "extractTextsMermaid").mockResolvedValue(["Pie", "A"]);
		const readResource = jest.fn(async (src: string) =>
			src === "./chart.mermaid" ? 'pie title Items\n"A" : 3' : undefined,
		);
		const content: JSONContent[] = [
			{
				type: "diagrams",
				attrs: {
					diagramName: DiagramType.mermaid,
					src: "./chart.mermaid",
					title: "Fig",
				},
			},
		];
		const actual = await new SearchArticleContentParser({
			items: content,
			getFragmentItems,
			getPropertyValue,
			getLinkId,
			readResource,
			lang: "none",
			articleId: "test-mermaid-src",
			title: "",
		}).parse();
		expect(readResource).toHaveBeenCalledWith("./chart.mermaid");
		expect(loadSpy).toHaveBeenCalledWith('pie title Items\n"A" : 3');
		expect(toHierarchical(actual)).toEqual([
			{
				type: "block",
				title: "Fig",
				metadata: { type: "diagram", diagramType: DiagramType.mermaid },
				items: [
					{ type: "text", text: "Pie" },
					{ type: "text", text: "A" },
				],
			},
		]);
	});

	it("skips plant-uml when no diagram renderer is set", async () => {
		const content: JSONContent[] = [
			{
				type: "diagrams",
				attrs: {
					diagramName: DiagramType["plant-uml"],
					content: "@startuml\nAlice -> Bob\n@enduml",
				},
			},
		];
		const actual = await new SearchArticleContentParser({
			items: content,
			getFragmentItems,
			getPropertyValue,
			getLinkId,
			lang: "none",
			articleId: "test-plantuml-skip",
			title: "",
		}).parse();
		expect(toHierarchical(actual)).toEqual([]);
	});

	it("indexes plant-uml as diagram item", async () => {
		const plantUmlToSvgSpy = jest
			.spyOn(plantUmlToSvgModule, "plantUmlToSvg")
			.mockResolvedValue("<svg><text>Alice</text><text>Bob</text></svg>");
		const content: JSONContent[] = [
			{
				type: "diagrams",
				attrs: {
					diagramName: DiagramType["plant-uml"],
					content: "@startuml\nAlice -> Bob\n@enduml",
				},
			},
		];
		const actual = await new SearchArticleContentParser({
			items: content,
			getFragmentItems,
			getPropertyValue,
			getLinkId,
			getDiagramRendererServerUrl: async () => "random-url",
			lang: "none",
			articleId: "test-plantuml",
			title: "",
		}).parse();
		expect(plantUmlToSvgSpy).toHaveBeenCalledWith("@startuml\nAlice -> Bob\n@enduml", "random-url");
		expect(toHierarchical(actual)).toEqual([
			{
				type: "block",
				title: "",
				metadata: { type: "diagram", diagramType: DiagramType["plant-uml"] },
				items: [
					{ type: "text", text: "Alice" },
					{ type: "text", text: "Bob" },
				],
			},
		]);
	});

	it("indexes db-table as text label and field table", async () => {
		const content: JSONContent[] = [
			{
				type: "db-table",
				attrs: {
					object: {
						code: "MyTable",
						title: { default: "My Table Title" },
						description: null,
						fields: [
							{
								code: "ID",
								title: { default: "Identifier" },
								sqlType: "int",
								primary: true,
								nullable: false,
							},
							{
								code: "Name",
								title: { default: "Full Name" },
								sqlType: "varchar",
								nullable: false,
							},
						],
					},
				},
			},
		];
		const actual = await new SearchArticleContentParser({
			items: content,
			getFragmentItems,
			getPropertyValue,
			getLinkId,
			lang: "none",
			articleId: "test-dbtable",
			title: "",
		}).parse();
		expect(toHierarchical(actual)).toEqual([
			{ type: "text", text: "MyTable" },
			{ type: "text", text: "My Table Title" },
			{ type: "text", text: "ID" },
			{ type: "text", text: "int" },
			{ type: "text", text: "Identifier" },
			{ type: "text", text: "Name" },
			{ type: "text", text: "varchar" },
			{ type: "text", text: "Full Name" },
		]);
	});

	it("indexes db-table with no title using code only", async () => {
		const content: JSONContent[] = [
			{
				type: "db-table",
				attrs: {
					object: {
						code: "Bare",
						title: null,
						fields: [{ code: "ID", sqlType: "int" }],
					},
				},
			},
		];
		const actual = await new SearchArticleContentParser({
			items: content,
			getFragmentItems,
			getPropertyValue,
			getLinkId,
			lang: "none",
			articleId: "test-dbtable-bare",
			title: "",
		}).parse();
		expect(toHierarchical(actual)).toEqual([
			{ type: "text", text: "Bare" },
			{ type: "text", text: "ID" },
			{ type: "text", text: "int" },
		]);
	});

	it("indexes db-diagram via getDbDiagramTexts callback", async () => {
		const texts = ["Order: Sales Order", "ID", "Order ID", "int", "Amount", "decimal"];
		const getDbDiagramTexts = jest.fn(async (_src: string, _tags: string, _primary: string) => texts);
		const content: JSONContent[] = [
			{ type: "db-diagram", attrs: { src: "./diagrams/Sales.yaml", tags: "finance", primary: "Order" } },
		];
		const actual = await new SearchArticleContentParser({
			items: content,
			getFragmentItems,
			getPropertyValue,
			getLinkId,
			getDbDiagramTexts,
			lang: "none",
			articleId: "test-dbdiagram",
			title: "",
		}).parse();
		expect(getDbDiagramTexts).toHaveBeenCalledWith("./diagrams/Sales.yaml", "finance", "Order");
		expect(toHierarchical(actual)).toEqual([
			{
				type: "block",
				title: "",
				metadata: { type: "diagram", diagramType: "Db-diagram" },
				items: texts.map((text) => ({ type: "text", text })),
			},
		]);
	});

	it("skips db-diagram when getDbDiagramTables is not provided", async () => {
		const content: JSONContent[] = [
			{ type: "db-diagram", attrs: { src: "./diagrams/Foo.yaml", tags: "", primary: "" } },
		];
		const actual = await new SearchArticleContentParser({
			items: content,
			getFragmentItems,
			getPropertyValue,
			getLinkId,
			lang: "none",
			articleId: "test-dbdiagram-skip",
			title: "",
		}).parse();
		expect(toHierarchical(actual)).toEqual([]);
	});

	it("does not throw 'finish called with an open block' for a collapsible note inside a table cell", async () => {
		const note = (title: string, items: JSONContent[]): JSONContent => ({
			type: "note",
			attrs: { type: "lab", title, collapsed: true },
			content: items,
		});
		const content: JSONContent[] = [
			{
				type: "table",
				attrs: { header: "row" },
				content: [
					{
						type: "tableRow",
						content: [
							{
								type: "tableCell",
								content: [
									note("Outer", [
										note("Inner", [
											{ type: "paragraph", content: [{ type: "text", text: "Content" }] },
										]),
									]),
								],
							},
						],
					},
				],
			},
		];
		const actual = await new SearchArticleContentParser({
			items: content,
			getFragmentItems,
			getPropertyValue,
			getLinkId,
			lang: "none",
			articleId: "test-table-note",
			title: "",
		}).parse();
		expect(toHierarchical(actual)).toEqual([
			{
				type: "block",
				title: "Outer",
				items: [{ type: "block", title: "Inner", items: [{ type: "text", text: "Content" }] }],
			},
		]);
	});

	it("takes the note title from its noteTitle node", async () => {
		const content: JSONContent[] = [
			{
				type: "note",
				attrs: { type: "danger", collapsed: true },
				content: [
					{ type: "noteTitle", content: [{ type: "text", text: "Автоматической миграции нет." }] },
					{ type: "paragraph", content: [{ type: "text", text: "Body" }] },
				],
			},
		];
		const options = {
			items: content,
			getFragmentItems,
			getPropertyValue,
			getLinkId,
			lang: "none" as const,
			articleId: "test-note-title-node",
			title: "",
		};
		const expected = [
			{ type: "block", title: "Автоматической миграции нет.", items: [{ type: "text", text: "Body" }] },
		];
		expect(toHierarchical(await new SearchArticleContentParser(options).parse())).toEqual(expected);
	});

	it.each(["paragraph", "heading"])("indexes the fragment behind a fragment link in a %s", async (type) => {
		const owner = {} as ReadonlyCatalog;
		const getFragmentItems = jest.fn(async ({ id }: FragmentReference) => ({
			items: [{ type: "paragraph", content: [{ type: "text", text: "Fragment tooltip text" }] }],
			owner,
			path: `fragments/${id}.md`,
		}));

		const actual = await new SearchArticleContentParser({
			items: [
				{
					type,
					attrs: type === "heading" ? { level: 2 } : undefined,
					content: [
						{
							type: "text",
							text: "Link text",
							marks: [{ type: "fragment-link", attrs: { id: "tooltip" } }],
						},
					],
				},
				{ type: "paragraph", content: [{ type: "text", text: "After" }] },
			],
			getFragmentItems,
			getPropertyValue,
			getLinkId,
			lang: "none",
			articleId: "test-fragment-link",
			title: "",
		}).parse();

		expect(getFragmentItems).toHaveBeenCalledWith({ id: "tooltip", type: undefined }, undefined);
		expect(toHierarchical(actual)).toEqual(
			type === "heading"
				? [
						{
							type: "block",
							title: "Link text",
							items: [
								{ type: "block", title: "", items: [{ type: "text", text: "Fragment tooltip text" }] },
								{ type: "text", text: "After" },
							],
						},
					]
				: [
						{ type: "text", text: "Link text" },
						{ type: "block", title: "", items: [{ type: "text", text: "Fragment tooltip text" }] },
						{ type: "text", text: "After" },
					],
		);
	});

	it("looks a nested fragment up in the catalog that owns the enclosing one", async () => {
		const owner = {} as ReadonlyCatalog;
		const calls: [FragmentReference, ReadonlyCatalog | undefined][] = [];
		const paragraph = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });
		const fragments: Record<string, JSONContent[]> = {
			outer: [paragraph("Outer text"), { type: "fragment", attrs: { id: "inner" } }],
			inner: [paragraph("Inner text")],
		};

		const actual = await new SearchArticleContentParser({
			items: [{ type: "fragment", attrs: { id: "outer", type: "workspace" } }, paragraph("After")],
			getFragmentItems: async (fragment, within) => {
				calls.push([fragment, within]);
				return { items: fragments[fragment.id], owner, path: fragment.id };
			},
			getPropertyValue,
			getLinkId,
			lang: "none",
			articleId: "test-nested-fragment",
			title: "",
		}).parse();

		expect(calls).toEqual([
			[{ id: "outer", type: "workspace" }, undefined],
			[{ id: "inner", type: undefined }, owner],
		]);
		expect(toHierarchical(actual)).toEqual([
			{ type: "text", text: "Outer text" },
			{ type: "text", text: "Inner text" },
			{ type: "text", text: "After" },
		]);
	});

	it.each<[string, Record<string, [string, string]>, string]>([
		["includes itself", { self: ["Self text", "self"] }, "self"],
		["includes itself through another one", { a: ["A text", "b"], b: ["B text", "a"] }, "a"],
	])("expands a fragment that %s once", async (_, graph, start) => {
		const owner = {} as ReadonlyCatalog;
		const getFragmentItems = jest.fn(async ({ id }: FragmentReference) => {
			const [text, next] = graph[id];
			return {
				items: [
					{ type: "paragraph", content: [{ type: "text", text }] },
					{ type: "fragment", attrs: { id: next, type: "workspace" } },
				],
				owner,
				path: `fragments/${id}.md`,
			};
		});

		const actual = await new SearchArticleContentParser({
			items: [{ type: "fragment", attrs: { id: start, type: "workspace" } }],
			getFragmentItems,
			getPropertyValue,
			getLinkId,
			lang: "none",
			articleId: "test-fragment-loop",
			title: "",
		}).parse();

		expect(toHierarchical(actual)).toEqual(Object.values(graph).map(([text]) => ({ type: "text", text })));
		expect(getFragmentItems).toHaveBeenCalledTimes(Object.keys(graph).length + 1);
	});

	it("awaits async cell content (deferred fragment) before finishing", async () => {
		const owner = {} as ReadonlyCatalog;
		const deferredFragment = ({ id }: FragmentReference) =>
			new Promise<SearchFragment | undefined>((resolve) =>
				setTimeout(
					() =>
						resolve(
							id === "frag-1"
								? {
										items: [
											{ type: "paragraph", content: [{ type: "text", text: "Fragment text" }] },
										],
										owner,
										path: "frag-1",
									}
								: undefined,
						),
					0,
				),
			);
		const content: JSONContent[] = [
			{
				type: "table",
				attrs: { header: "row" },
				content: [
					{
						type: "tableRow",
						content: [
							{
								type: "tableCell",
								content: [
									{
										type: "note",
										attrs: { type: "lab", title: "TTT", collapsed: true },
										content: [{ type: "fragment", attrs: { id: "frag-1" } }],
									},
								],
							},
						],
					},
				],
			},
		];
		const actual = await new SearchArticleContentParser({
			items: content,
			getFragmentItems: deferredFragment,
			getPropertyValue,
			getLinkId,
			lang: "none",
			articleId: "test-table-fragment",
			title: "",
		}).parse();
		expect(toHierarchical(actual)).toEqual([
			{ type: "block", title: "TTT", items: [{ type: "text", text: "Fragment text" }] },
		]);
	});
});

describe.each(["local", "remote"])("%s fragment links", (target) => {
	const parse = async (items: JSONContent[], fragmentItems?: JSONContent[]) => {
		const options = {
			items,
			articleId: "formatted-fragment-link",
			title: "",
			lang: "none" as const,
			getPropertyValue,
			getLinkId,
			getFragmentItems: async ({ id, type }: FragmentReference) => ({
				items: fragmentItems ?? [
					{ type: "paragraph", content: [{ type: "text", text: `${type ?? "catalog"} ${id}` }] },
				],
				owner: {} as ReadonlyCatalog,
				path: `${type ?? "catalog"}/${id}.md`,
			}),
		};
		return target === "local"
			? toHierarchical(await new SearchArticleContentParser(options).parse())
			: new RemoteSearchArticleContentParser({ ...options, remoteVersion: new SemVer("0.0.7") }).parse();
	};
	const link = (text: string, type?: string, bold = false): JSONContent => ({
		type: "text",
		text,
		marks: [{ type: "fragment-link", attrs: { id: "tooltip", type } }, ...(bold ? [{ type: "strong" }] : [])],
	});

	it.each(["paragraph", "heading"])("restores article headings after a tooltip in a %s", async (type) => {
		const heading = (text: string, level: number): JSONContent => ({
			type: "heading",
			attrs: { level },
			content: [{ type: "text", text }],
		});
		const paragraph = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });
		const actual = await parse(
			[
				heading("Article section", 2),
				{ type, attrs: type === "heading" ? { level: 3 } : undefined, content: [link("Link")] },
				paragraph("Article continuation"),
				heading("Next section", 4),
				paragraph("Next content"),
			],
			[heading("Tooltip heading", 1), paragraph("Tooltip body")],
		);
		const content = [
			{
				type: "block",
				title: "",
				items: [{ type: "block", title: "Tooltip heading", items: [{ type: "text", text: "Tooltip body" }] }],
			},
			{ type: "text", text: "Article continuation" },
			{ type: "block", title: "Next section", items: [{ type: "text", text: "Next content" }] },
		];
		expect(actual).toEqual([
			{
				type: "block",
				title: "Article section",
				items:
					type === "heading"
						? [{ type: "block", title: "Link", items: content }]
						: [{ type: "text", text: "Link" }, ...content],
			},
		]);
	});

	it("restores the article section when tooltip content fails to parse", async () => {
		const paragraph = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });
		const actual = await parse(
			[
				{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Article section" }] },
				{ type: "paragraph", content: [link("Link")] },
				paragraph("Article continuation"),
			],
			[
				{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Tooltip heading" }] },
				{ type: "paragraph", content: [{ type: "inline-property", attrs: { bind: "missing" } }] },
			],
		);
		expect(actual).toEqual([
			{
				type: "block",
				title: "Article section",
				items: [
					{ type: "text", text: "Link" },
					{ type: "block", title: "", items: [{ type: "block", title: "Tooltip heading", items: [] }] },
					{ type: "text", text: "Article continuation" },
				],
			},
		]);
	});

	it.each(["paragraph", "heading"])("expands one formatted link once in a %s", async (type) => {
		const actual = await parse([
			{
				type,
				attrs: type === "heading" ? { level: 2 } : undefined,
				content: [link("See "), link("this", undefined, true), link(" definition")],
			},
		]);
		const tooltip = { type: "block", title: "", items: [{ type: "text", text: "catalog tooltip" }] };
		expect(actual).toEqual(
			type === "heading"
				? [{ type: "block", title: "See this definition", items: [tooltip] }]
				: [{ type: "text", text: "See this definition" }, tooltip],
		);
	});

	it("keeps separate links to the same fragment on either side of plain text", async () => {
		expect(
			await parse([
				{ type: "paragraph", content: [link("First"), { type: "text", text: " / " }, link("Second")] },
			]),
		).toEqual([
			{ type: "text", text: "First / Second" },
			{ type: "block", title: "", items: [{ type: "text", text: "catalog tooltip" }] },
			{ type: "block", title: "", items: [{ type: "text", text: "catalog tooltip" }] },
		]);
	});

	it("keeps adjacent links with the same id in different scopes", async () => {
		expect(
			await parse([{ type: "paragraph", content: [link("Catalog "), link("Workspace", "workspace")] }]),
		).toEqual([
			{ type: "text", text: "Catalog Workspace" },
			{ type: "block", title: "", items: [{ type: "text", text: "catalog tooltip" }] },
			{ type: "block", title: "", items: [{ type: "text", text: "workspace tooltip" }] },
		]);
	});
});

describe("RemoteSearchArticleContentParser", () => {
	it("remoteVersion <0.0.7 loads the definition from src and keeps only the title when the file is missing", async () => {
		const readResource = jest.fn(async (src: string) => {
			if (src === "./exists.mermaid") return "flowchart LR\nA --> B";
			return undefined;
		});
		const content: JSONContent[] = [
			{
				type: "diagrams",
				attrs: {
					diagramName: DiagramType.mermaid,
					src: "./exists.mermaid",
					title: "From file",
				},
			},
			{
				type: "diagrams",
				attrs: {
					diagramName: DiagramType.mermaid,
					src: "./missing.mermaid",
					title: "Missing",
				},
			},
		];
		const actual = await new RemoteSearchArticleContentParser({
			items: content,
			getFragmentItems,
			getPropertyValue,
			lang: "none",
			readResource,
			remoteVersion: new SemVer("0.0.6"),
		}).parse();
		expect(readResource).toHaveBeenCalledWith("./exists.mermaid");
		expect(readResource).toHaveBeenCalledWith("./missing.mermaid");
		expect(actual).toEqual([
			{
				type: "text",
				text: "From file",
			},
			{
				type: "text",
				text: "flowchart LR\nA --> B",
			},
			{
				type: "text",
				text: "Missing",
			},
		]);
	});
});

test("records properties for every tab in a filtered group, including untagged and nested tabs", async () => {
	const paragraph = { type: "paragraph", content: [{ type: "text", text: "f,kfrf" }] };
	const actual = await new SearchArticleContentParser({
		articleId: "login",
		title: "Login",
		lang: "none",
		getFragmentItems,
		getPropertyValue,
		getLinkId,
		items: [
			{
				type: "tabs",
				content: [
					{
						type: "tab",
						attrs: { name: "Cloud", property: [{ id: "distribution", value: ["cloud"] }] },
						content: [paragraph],
					},
					{
						type: "tab",
						attrs: { name: "Shared" },
						content: [
							{
								type: "tabs",
								content: [{ type: "tab", attrs: { name: "Ordinary" }, content: [paragraph] }],
							},
						],
					},
					{
						type: "tab",
						attrs: { name: "Enterprise", property: [{ id: "distribution", value: ["enterprise"] }] },
						content: [paragraph],
					},
				],
			},
		],
	}).parse();
	expect(actual.entries.filter((entry) => entry.metadata?.type === "tab").map((entry) => entry.metadata)).toEqual([
		{ type: "tab", properties: [{ id: "distribution", value: ["cloud"] }] },
		{ type: "tab", properties: [] },
		{ type: "tab", properties: [{ id: "distribution", value: ["enterprise"] }] },
	]);
	expect(actual.entries.find((entry) => entry.text === "Ordinary").metadata).toBeUndefined();
});
