import { createEventEmitter } from "@core/Event/EventEmitter";
import Path from "@core/FileProvider/Path/Path";
import type { Article, Content } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import type { Catalog, ItemFilter } from "@core/FileStructue/Catalog/Catalog";
import type CatalogEvents from "@core/FileStructue/Catalog/CatalogEvents";
import type { FSEvents } from "@core/FileStructue/FileStructure";
import type { ItemEvents } from "@core/FileStructue/Item/Item";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import ArticleRelations from "@core/Resource/ArticleRelations";
import { RwLock } from "@core/utils/rwlock";
import ParseError from "@ext/markdown/core/Parser/Error/ParseError";
import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import { type Property, PropertyTypes, type PropertyValue } from "@ext/properties/models";
import Permission from "@ext/security/logic/Permission/Permission";
import User from "@ext/security/logic/User/User";
import get from "./get";

const parser = new MarkdownParser();

const catalogProperties: Property[] = [
	{ id: "State", name: "State", type: PropertyTypes.enum, values: ["Open", "InProgress", "Closed"] } as Property,
	{ id: "Tags", name: "Tags", type: PropertyTypes.many, values: ["FE", "BE"] } as Property,
	{ id: "Start", name: "Start", type: PropertyTypes.date } as Property,
	{ id: "End", name: "End", type: PropertyTypes.date } as Property,
];

interface FakeArticleInput {
	path: string;
	title: string;
	markdown?: string;
	properties?: PropertyValue[];
	staticLinks?: string[];
	hidden?: boolean;
	parseOnInit?: boolean;
}

const makeArticle = async ({
	path,
	title,
	markdown = "",
	properties = [],
	staticLinks = [],
	hidden = false,
	parseOnInit = true,
}: FakeArticleInput) => {
	const parsedContent = RwLock.store<Content>(null);
	const events = createEventEmitter<ItemEvents>();
	let stale = false;

	const resources = staticLinks.map((target) => new Path(target));
	const linkManager = { resources, getAbsolutePath: (p: Path) => p };
	const parsingContext = { getLinkManager: () => linkManager, fragment: [] } as unknown as Content["parsedContext"];
	const buildContent = async (): Promise<Content> => ({
		...(await parser.parse(markdown)),
		parsedContext: parsingContext,
	});

	if (parseOnInit) {
		const content = await buildContent();
		await parsedContent.write(() => content);
	}

	const article = {
		type: ItemType.article,
		ref: { path: new Path(path), storageId: path },
		props: { title, properties, hidden },
		neededPermission: new Permission([]),
		logicPath: path.replace(/\.md$/, ""),
		events,
		parsedContent,
		getTitle: () => title,
		titleInFrontmatter: true,
		getContent: async () => markdown,
		isParseStale: () => stale,
		markParseStale: () => {
			stale = true;
		},
		beginParse: () => () => {
			stale = false;
		},
		buildContent,
		parsingContext,
	};

	return article as unknown as Article & {
		buildContent: () => Promise<Content>;
		parsingContext: Content["parsedContext"];
	};
};

const setupCatalog = async (articles: Awaited<ReturnType<typeof makeArticle>>[]) => {
	const _fsEvents = createEventEmitter<FSEvents>();
	const catalogEvents = createEventEmitter<CatalogEvents>();
	const byPath = new Map(articles.map((item) => [item.ref.path.value, item]));

	const catalog = {
		name: "docs",
		basePath: new Path("docs"),
		events: catalogEvents,
		props: { properties: catalogProperties },
		getContentItems: () => articles,
		findItemByItemPath: <T>(path: Path) => byPath.get(path.value) as unknown as T,
		getPathname: async (item: Article) => `/${item.logicPath}`,
		deref: {
			getItems: (filters: ItemFilter[] = []) =>
				articles.filter((item) => filters.every((filter) => filter(item, catalog as unknown as Catalog))),
		},
	} as unknown as Catalog;

	const parseIfParsable = jest.fn(async (target: Catalog, item: (typeof articles)[number]) => {
		const contextualParser = {
			parse: async (...args: Parameters<MarkdownParser["parse"]>) => ({
				...(await parser.parse(...args)),
				parsedContext: item.parsingContext,
			}),
		} as MarkdownParser;
		try {
			await parseContent(item, target, ctx, contextualParser, { fromArticle: async () => undefined } as never);
		} catch {
			/* A broken body keeps the previously parsed links. */
		}
	});

	Reflect.set(get, "_app", {
		wm: { current: () => ({ getCatalog: jest.fn().mockResolvedValue(catalog) }) },
		sitePresenterFactory: { fromContext: () => ({ parseIfParsable }) },
		relations: new ArticleRelations(),
		parser,
		parserContextFactory: {
			fromArticle: jest.fn(async () => undefined),
		},
	});

	return { catalog, parseIfParsable };
};

const ctx = {
	user: new User(),
	contentLanguage: undefined,
} as never;

describe("catalog/links/links/get (View outgoing links, gh#885)", () => {
	test("includes articles rendered by a Kanban View in Links from article", async () => {
		const roadmap = await makeArticle({
			path: "docs/roadmap.md",
			title: "Roadmap",
			markdown: '<view defs="State=Closed" groupby="State" display="Kanban"/>',
		});
		const taskOpen = await makeArticle({
			path: "docs/task-open.md",
			title: "Open Task",
			properties: [{ id: "State", value: ["Open"] }],
		});
		const taskProgress = await makeArticle({
			path: "docs/task-progress.md",
			title: "In Progress Task",
			properties: [{ id: "State", value: ["InProgress"] }],
		});
		const taskClosed = await makeArticle({
			path: "docs/task-closed.md",
			title: "Closed Task",
			properties: [{ id: "State", value: ["Closed"] }],
		});

		await setupCatalog([roadmap, taskOpen, taskProgress, taskClosed]);

		const links = await get.do({ catalogName: "docs", articlePath: "docs/roadmap.md", ctx });

		expect(links).toEqual([
			{ title: "Open Task", pathname: "/docs/task-open" },
			{ title: "In Progress Task", pathname: "/docs/task-progress" },
		]);
	});

	test("deduplicates targets shared between markdown links, multiple groups, and multiple views, and excludes self", async () => {
		const overview = await makeArticle({
			path: "docs/overview.md",
			title: "Overview",
			properties: [{ id: "Tags", value: ["FE"] }],
			staticLinks: ["docs/task-a.md"],
			markdown: ['<view groupby="Tags" display="List"/>', "", '<view defs="State=Closed" display="List"/>'].join(
				"\n",
			),
		});
		const taskA = await makeArticle({
			path: "docs/task-a.md",
			title: "Task A",
			properties: [
				{ id: "Tags", value: ["FE", "BE"] },
				{ id: "State", value: ["Open"] },
			],
		});
		const taskB = await makeArticle({
			path: "docs/task-b.md",
			title: "Task B",
			properties: [{ id: "State", value: ["Open"] }],
		});

		await setupCatalog([overview, taskA, taskB]);

		const links = await get.do({ catalogName: "docs", articlePath: "docs/overview.md", ctx });

		expect(links).toEqual([
			{ title: "Task A", pathname: "/docs/task-a" },
			{ title: "Task B", pathname: "/docs/task-b" },
		]);
	});

	test("finds views nested inside containers and embedded fragments", async () => {
		const viewInFragment = await parser.parse('<view defs="State=Closed" display="List"/>');
		const fragmentChildren = viewInFragment.tree.content;

		const container = await makeArticle({
			path: "docs/container.md",
			title: "Container",
			markdown: ["<note>", "", '<view defs="State=Closed&InProgress" display="List"/>', "", "</note>"].join("\n"),
		});
		await container.parsedContent.write((content) => ({
			...content,
			tree: {
				...content.tree,
				content: [
					...content.tree.content,
					{ type: "fragment", attrs: { id: "frag-1", content: fragmentChildren }, content: [] } as never,
				],
			},
		}));

		const taskOpen = await makeArticle({
			path: "docs/task-open.md",
			title: "Open Task",
			properties: [{ id: "State", value: ["Open"] }],
		});
		const taskProgress = await makeArticle({
			path: "docs/task-progress.md",
			title: "In Progress Task",
			properties: [{ id: "State", value: ["InProgress"] }],
		});

		await setupCatalog([container, taskOpen, taskProgress]);

		const links = await get.do({ catalogName: "docs", articlePath: "docs/container.md", ctx });

		expect(links).toEqual([
			{ title: "Open Task", pathname: "/docs/task-open" },
			{ title: "In Progress Task", pathname: "/docs/task-progress" },
		]);
	});

	test("returns no view links for Kanban without valid groupby or Gantt without two date properties", async () => {
		const unconfigured = await makeArticle({
			path: "docs/unconfigured.md",
			title: "Unconfigured",
			markdown: ['<view display="Kanban"/>', "", '<view select="Start" display="Gantt"/>'].join("\n"),
		});
		const task = await makeArticle({
			path: "docs/task.md",
			title: "Task",
			properties: [{ id: "State", value: ["Open"] }],
		});

		await setupCatalog([unconfigured, task]);

		const links = await get.do({ catalogName: "docs", articlePath: "docs/unconfigured.md", ctx });

		expect(links).toEqual([]);
	});

	test("excludes articles hidden by catalog item filters", async () => {
		const board = await makeArticle({
			path: "docs/board.md",
			title: "Board",
			markdown: '<view defs="State=Closed" display="List"/>',
		});
		const visible = await makeArticle({
			path: "docs/visible.md",
			title: "Visible",
			properties: [{ id: "State", value: ["Open"] }],
		});
		const hidden = await makeArticle({
			path: "docs/hidden.md",
			title: "Hidden",
			properties: [{ id: "State", value: ["Open"] }],
			hidden: true,
		});

		await setupCatalog([board, visible, hidden]);

		const links = await get.do({ catalogName: "docs", articlePath: "docs/board.md", ctx });

		expect(links).toEqual([{ title: "Visible", pathname: "/docs/visible" }]);
	});

	test("includes categories matched by a View and Gantt views configured with two date properties (ignoring deleted properties in select)", async () => {
		const timeline = await makeArticle({
			path: "docs/timeline.md",
			title: "Timeline",
			markdown: '<view defs="State=Closed" select="deleted-prop,Start,End" display="Gantt"/>',
		});
		const section = await makeArticle({
			path: "docs/section/_index.md",
			title: "Section Epic",
			properties: [
				{ id: "State", value: ["Open"] },
				{ id: "Start", value: ["2026-11-01"] },
				{ id: "End", value: ["2026-11-10"] },
			],
		});
		(section as unknown as { type: ItemType }).type = ItemType.category;

		await setupCatalog([timeline, section]);

		const links = await get.do({ catalogName: "docs", articlePath: "docs/timeline.md", ctx });

		expect(links).toEqual([{ title: "Section Epic", pathname: "/docs/section/_index" }]);
	});

	test("reparses a stale article when the article links were already read", async () => {
		const board = await makeArticle({
			path: "docs/board.md",
			title: "Board",
			markdown: "Plain text",
		});
		const task = await makeArticle({
			path: "docs/task.md",
			title: "Task",
			properties: [{ id: "State", value: ["Open"] }],
		});

		await setupCatalog([board, task]);

		// Read the links while the article has no view yet.
		expect(await get.do({ catalogName: "docs", articlePath: "docs/board.md", ctx })).toEqual([]);

		// Simulate an external edit adding a View and marking the article stale.
		(board as unknown as { getContent: () => Promise<string> }).getContent = async () =>
			'<view defs="State=Closed" display="List"/>';
		board.markParseStale();

		const links = await get.do({ catalogName: "docs", articlePath: "docs/board.md", ctx });

		expect(links).toEqual([{ title: "Task", pathname: "/docs/task" }]);
	});

	test("parses an unparsed category on the first request and falls back to static links on a body ParseError", async () => {
		const child = await makeArticle({
			path: "docs/folder/child.md",
			title: "Child Article",
		});
		const folder = await makeArticle({
			path: "docs/folder/_index.md",
			title: "Folder",
			markdown: "",
			parseOnInit: false,
		});
		(folder as unknown as { type: ItemType }).type = ItemType.category;
		(folder as unknown as { items: Article[] }).items = [child];
		(folder as unknown as { getFilteredItems: () => Article[] }).getFilteredItems = () => [child];

		const broken = await makeArticle({
			path: "docs/broken.md",
			title: "Broken",
			markdown: "ok",
			staticLinks: ["docs/folder/child.md"],
		});

		await setupCatalog([folder, child, broken]);
		// First request on the unparsed category synthesizes its child-links view right away.
		expect(await get.do({ catalogName: "docs", articlePath: "docs/folder/_index.md", ctx })).toEqual([
			{ title: "Child Article", pathname: "/docs/folder/child" },
		]);

		// A ParseError while reparsing a stale article keeps its static links instead of failing the command.
		broken.markParseStale();
		const parseSpy = jest
			.spyOn(parser, "parse")
			.mockRejectedValueOnce(new ParseError(new Error("syntax error"), "broken"));
		try {
			expect(await get.do({ catalogName: "docs", articlePath: "docs/broken.md", ctx })).toEqual([
				{ title: "Child Article", pathname: "/docs/folder/child" },
			]);
		} finally {
			parseSpy.mockRestore();
		}
	});
});
