import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { JSONContent } from "@tiptap/core";
import getRenderContent from "./getRenderContent";
import getRenderContentByLogicPath from "./getRenderContentByLogicPath";

jest.mock("@core/FileStructue/Article/parseContent", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn(async (article) => article.parsed),
}));

jest.mock("@ext/article/utils/getArticleBreadcrumbs", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn(async () => []),
}));

const makeQuestionTree = (): JSONContent => ({
	type: "doc",
	content: [
		{
			type: "question",
			attrs: { id: "q1", type: "one", required: false },
			content: [
				{ type: "paragraph", content: [{ type: "text", text: "Pick one" }] },
				{
					type: "questionAnswer",
					attrs: { answerId: "a1", questionId: "q1", type: "radio" },
					content: [{ type: "paragraph", content: [{ type: "text", text: "First" }] }],
				},
			],
		},
	],
});

describe("getRenderContent commands", () => {
	test("getRenderContent returns stored questions parsed from tree", async () => {
		const tree = makeQuestionTree();
		const article = {
			props: {},
			ref: { path: new Path("cat/a.md") },
			getTitle: () => "Article A",
			parsed: { tree },
			parsedContent: {
				read: async (fn: (p: { tree: typeof tree }) => unknown) => fn({ tree }),
			},
		};
		const catalog = {
			name: "cat",
			basePath: new Path("cat"),
			props: {},
			getRootCategoryRef: () => ({ path: new Path("cat/_index.md") }),
			toCatalogRelativePath: () => new Path("a.md"),
			findItemByItemPath: () => article,
			getPathname: async () => "/cat/a",
		};
		const app = {
			parser: {},
			parserContextFactory: {},
			sitePresenterFactory: {
				fromContext: () => ({ serializeArticleProps: async () => ({ title: "Article A" }) }),
			},
			wm: { current: () => ({ getCatalog: async () => catalog, getAllCatalogs: () => new Map() }) },
		};
		const ctx = {
			user: {
				isLogged: false,
				workspacePermission: { someEnough: () => true },
				catalogPermission: { enough: () => true },
			},
		} as unknown as Context;

		const cmd = Object.create(getRenderContent);
		cmd._app = app;
		cmd._commands = {};
		const result = await cmd.do({
			ctx,
			catalogName: "cat",
			articlePath: new Path("cat/index.md"),
			articleRelativePath: new Path("./a.md"),
		});

		expect(result.questions).toBeDefined();
		expect(result.questions.q1).toMatchObject({ id: "q1", type: "one" });
		expect(result.questions.q1.answers.a1).toBeDefined();
	});

	test("getRenderContentByLogicPath returns stored questions parsed from tree", async () => {
		const tree = makeQuestionTree();
		const article = {
			props: {},
			ref: { path: new Path("cat/a.md") },
			getTitle: () => "Article A",
			parsed: { tree },
			parsedContent: {
				read: async (fn: (p: { tree: typeof tree }) => unknown) => fn({ tree }),
			},
		};
		const catalog = {
			name: "cat",
			props: { supportedLanguages: [] },
			findArticle: () => article,
		};
		const app = {
			parser: {},
			parserContextFactory: {},
			wm: { current: () => ({ getCatalog: async () => catalog }) },
		};
		const ctx = {
			user: {
				isLogged: false,
				workspacePermission: { someEnough: () => true },
				catalogPermission: { enough: () => true },
			},
		} as unknown as Context;

		const cmd = Object.create(getRenderContentByLogicPath);
		cmd._app = app;
		cmd._commands = {};
		const result = await cmd.do({ ctx, catalogName: "cat", logicPath: "cat/a" });

		expect(result.questions).toBeDefined();
		expect(result.questions.q1).toMatchObject({ id: "q1", type: "one" });
		expect(result.questions.q1.answers.a1).toBeDefined();
	});
});
