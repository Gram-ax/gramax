import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type ApiRequest from "@core/Api/ApiRequest";
import type ApiResponse from "@core/Api/ApiResponse";
import { apiUtils } from "@core/Api/apiUtils";
import ApiMiddleware from "@core/Api/middleware/ApiMiddleware";
import { MainMiddleware } from "@core/Api/middleware/MainMiddleware";
import type Query from "@core/Api/Query";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import { ContentLanguage } from "@ext/localization/core/model/Language";
import { PropertyTypes, type PropertyValue } from "@ext/properties/models";
import { Display } from "@ext/properties/models/display";
import getViewRenderData from "./getViewRenderData";

interface FakeArticleInput {
	path: string;
	title: string;
	properties?: PropertyValue[];
}

const makeArticle = ({ path, title, properties = [] }: FakeArticleInput): Article =>
	({
		props: { properties },
		ref: { path: new Path(path) },
		getTitle: () => title,
	}) as unknown as Article;

const createCommand = (
	articles: Article[] = [
		makeArticle({
			path: "info-digest/guide.md",
			title: "Guide",
			properties: [{ id: "status", value: ["open"] }],
		}),
		makeArticle({
			path: "info-digest/done.md",
			title: "Done",
			properties: [{ id: "status", value: ["done"] }],
		}),
	],
	lookupArticles: Article[] = articles,
) => {
	const articlesByPath = new Map(lookupArticles.map((article) => [article.ref.path.value, article]));
	const findItemByItemPath = jest.fn((itemPath: Path) => articlesByPath.get(itemPath.value));
	const catalog = {
		name: "info-digest",
		props: {
			language: ContentLanguage.ru,
			properties: [{ id: "status", name: "status", type: PropertyTypes.enum, values: ["open", "done"] }],
		},
		deref: {
			getItems: jest.fn(() => articles),
		},
		findItemByItemPath,
		getPathname: jest.fn(async (article: Article) => `/${article.ref.path.value.replace(/\.md$/, "")}`),
	};
	const getCatalog = jest.fn(async (name: string) => (name === "info-digest" ? catalog : null));
	const current = jest.fn(() => ({ getCatalog }));

	const cmd = Object.create(getViewRenderData) as typeof getViewRenderData;
	Reflect.set(cmd, "_app", {
		parser: {},
		parserContextFactory: {},
		wm: { current },
	});

	return { cmd, catalog, findItemByItemPath, getCatalog, current };
};

describe("catalog/view/getRenderData", () => {
	const ctx = {
		user: {
			isLogged: false,
			workspacePermission: { someEnough: () => true },
			catalogPermission: { enough: () => true },
		},
		contentLanguage: ContentLanguage.ru,
	} as unknown as Context;

	test("returns filtered and grouped articles for a valid request body", async () => {
		const { cmd, getCatalog } = createCommand();
		const params = cmd.params(
			ctx,
			{ catalogName: "info-digest", articlePath: "info-digest/guide.md" },
			{
				defs: [{ id: "status", value: ["done"] }],
				orderby: [{ id: "status", value: ["open", "done"] }],
				groupby: ["status"],
				select: ["status"],
				display: Display.Table,
			},
		);

		const result = await cmd.do(params);

		expect(getCatalog).toHaveBeenCalledWith("info-digest", ctx);
		expect(result).toEqual([
			{
				group: ["open"],
				groupBy: "status",
				articles: [],
				subgroups: [
					{
						group: null,
						groupBy: undefined,
						articles: [
							{
								title: "Guide",
								resourcePath: "./guide.md",
								itemPath: "info-digest/guide.md",
								linkPath: "/info-digest/guide",
								otherProps: [
									{
										id: "status",
										name: "status",
										type: PropertyTypes.enum,
										values: ["open", "done"],
										value: ["open"],
									},
								],
							},
						],
					},
				],
			},
		]);
	});

	test("returns empty render group without throwing when body is undefined and no articles match", async () => {
		const currentArticle = makeArticle({ path: "info-digest/guide.md", title: "Guide" });
		const { cmd } = createCommand([], [currentArticle]);
		const params = cmd.params(ctx, { catalogName: "info-digest", articlePath: "info-digest/guide.md" }, undefined);

		const result = await cmd.do(params);

		expect(result).toEqual([{ group: null, groupBy: undefined, articles: [] }]);
	});

	test("returns all articles ungrouped without throwing when body is undefined", async () => {
		const guide = makeArticle({
			path: "info-digest/guide.md",
			title: "Guide",
			properties: [{ id: "status", value: ["open"] }],
		});
		const { cmd } = createCommand([guide]);
		const params = cmd.params(ctx, { catalogName: "info-digest", articlePath: "info-digest/guide.md" }, undefined);

		const result = await cmd.do(params);

		expect(result).toEqual([
			{
				group: null,
				groupBy: undefined,
				articles: [
					{
						title: "Guide",
						resourcePath: "./guide.md",
						itemPath: "info-digest/guide.md",
						linkPath: "/info-digest/guide",
						otherProps: [],
					},
				],
			},
		]);
	});

	test("renders a partial body omitting groupby and select", async () => {
		const guide = makeArticle({
			path: "info-digest/guide.md",
			title: "Guide",
			properties: [{ id: "status", value: ["open"] }],
		});
		const { cmd } = createCommand([guide]);

		const withoutGroupby = cmd.params(
			ctx,
			{ catalogName: "info-digest", articlePath: "info-digest/guide.md" },
			{ defs: [], orderby: [], display: Display.List },
		);
		await expect(cmd.do(withoutGroupby)).resolves.toEqual([
			{
				group: null,
				groupBy: undefined,
				articles: [expect.objectContaining({ itemPath: "info-digest/guide.md", otherProps: [] })],
			},
		]);

		const withoutSelect = cmd.params(
			ctx,
			{ catalogName: "info-digest", articlePath: "info-digest/guide.md" },
			{ defs: [], orderby: [], groupby: [], display: Display.List },
		);
		await expect(cmd.do(withoutSelect)).resolves.toEqual([
			{
				group: null,
				groupBy: undefined,
				articles: [expect.objectContaining({ itemPath: "info-digest/guide.md", otherProps: [] })],
			},
		]);
	});

	test("handles a system hierarchy property def without value", async () => {
		const guide = makeArticle({ path: "info-digest/guide.md", title: "Guide" });
		const { cmd } = createCommand([guide]);
		const params = cmd.params(
			ctx,
			{ catalogName: "info-digest", articlePath: "info-digest/guide.md" },
			{ defs: [{ id: "hierarchy" }], orderby: [], groupby: [], select: [], display: Display.List },
		);

		const result = await cmd.do(params);

		expect(result).toEqual([
			{
				group: null,
				groupBy: undefined,
				articles: [expect.objectContaining({ itemPath: "info-digest/guide.md" })],
			},
		]);
	});

	test.each<[string, unknown]>([
		["null", null],
		["string", "invalid"],
		["number", 123],
		["array", []],
	])("normalizes %s request body to empty view defaults", async (_label, body) => {
		const guide = makeArticle({ path: "info-digest/guide.md", title: "Guide" });
		const { cmd } = createCommand([guide]);
		const params = cmd.params(ctx, { catalogName: "info-digest", articlePath: "info-digest/guide.md" }, body);

		await expect(cmd.do(params)).resolves.toEqual([
			{
				group: null,
				groupBy: undefined,
				articles: [expect.objectContaining({ itemPath: "info-digest/guide.md", otherProps: [] })],
			},
		]);
	});

	test("normalizes malformed field values in request body", async () => {
		const guide = makeArticle({
			path: "info-digest/guide.md",
			title: "Guide",
			properties: [{ id: "status", value: ["open"] }],
		});
		const { cmd } = createCommand([guide]);

		const badContainers = cmd.params(
			ctx,
			{ catalogName: "info-digest", articlePath: "info-digest/guide.md" },
			{
				defs: "bad",
				orderby: "bad",
				groupby: "status",
				select: {},
				display: "Unknown",
			},
		);
		await expect(cmd.do(badContainers)).resolves.toEqual([
			{
				group: null,
				groupBy: undefined,
				articles: [expect.objectContaining({ itemPath: "info-digest/guide.md", otherProps: [] })],
			},
		]);

		const mixedElements = cmd.params(
			ctx,
			{ catalogName: "info-digest", articlePath: "info-digest/guide.md" },
			{
				defs: [null, { id: 123 }, { id: "status", value: "open" }],
				orderby: [null, { id: "status", value: 123 }],
				groupby: ["status", null, 42],
				select: ["status", 99],
				display: "Unknown",
			},
		);
		const result = await cmd.do(mixedElements);

		expect(result).toEqual([
			{
				group: ["open"],
				groupBy: "status",
				articles: [],
				subgroups: [
					{
						group: null,
						groupBy: undefined,
						articles: [
							expect.objectContaining({
								itemPath: "info-digest/guide.md",
								otherProps: [expect.objectContaining({ id: "status", value: ["open"] })],
							}),
						],
					},
				],
			},
		]);
	});

	test("does not allow body fields to override ctx, catalogName, or articlePath", async () => {
		const guide = makeArticle({ path: "info-digest/guide.md", title: "Guide" });
		const { cmd, getCatalog, findItemByItemPath } = createCommand([guide]);
		const otherCtx = { user: { isLogged: true } } as unknown as Context;

		const params = cmd.params(
			ctx,
			{ catalogName: "info-digest", articlePath: "info-digest/guide.md" },
			{
				ctx: otherCtx,
				catalogName: "other-catalog",
				articlePath: "other/article.md",
				defs: [],
				orderby: [],
				groupby: [],
				select: [],
				display: Display.List,
			},
		);

		const result = await cmd.do(params);

		expect(getCatalog).toHaveBeenCalledWith("info-digest", ctx);
		expect(findItemByItemPath).toHaveBeenCalledWith(expect.objectContaining({ value: "info-digest/guide.md" }));
		expect(result).toEqual([
			{
				group: null,
				groupBy: undefined,
				articles: [expect.objectContaining({ itemPath: "info-digest/guide.md" })],
			},
		]);
	});

	test.each<[string, unknown]>([
		["missing", undefined],
		["empty", ""],
		["array", ["info-digest"]],
		["null", null],
		["number", 123],
	])("returns [] without calling workspace when query catalogName is %s", async (_label, rawCatalogName) => {
		const { cmd, current, getCatalog } = createCommand();
		const params = cmd.params(
			ctx,
			{ catalogName: rawCatalogName, articlePath: "info-digest/guide.md" } as unknown as Query,
			undefined,
		);

		await expect(cmd.do(params)).resolves.toEqual([]);
		expect(current).not.toHaveBeenCalled();
		expect(getCatalog).not.toHaveBeenCalled();
	});

	test.each<[string, unknown]>([
		["missing", undefined],
		["empty", ""],
		["array", ["info-digest/guide.md"]],
		["null", null],
		["number", 123],
	])("returns [] without calling workspace when query articlePath is %s", async (_label, rawArticlePath) => {
		const { cmd, current, getCatalog } = createCommand();
		const params = cmd.params(
			ctx,
			{ catalogName: "info-digest", articlePath: rawArticlePath } as unknown as Query,
			undefined,
		);

		await expect(cmd.do(params)).resolves.toEqual([]);
		expect(current).not.toHaveBeenCalled();
		expect(getCatalog).not.toHaveBeenCalled();
	});

	test.each<[string, { catalogName?: string; articlePath?: Path }]>([
		["missing catalogName", { catalogName: undefined, articlePath: new Path("info-digest/guide.md") }],
		["empty catalogName", { catalogName: "", articlePath: new Path("info-digest/guide.md") }],
		["missing articlePath", { catalogName: "info-digest", articlePath: undefined }],
		["empty articlePath", { catalogName: "info-digest", articlePath: new Path("") }],
	])("returns [] when do is called directly with %s", async (_label, input) => {
		const { cmd, current, getCatalog } = createCommand();

		await expect(cmd.do({ ctx, ...input } as never)).resolves.toEqual([]);
		expect(current).not.toHaveBeenCalled();
		expect(getCatalog).not.toHaveBeenCalled();
	});

	test("resolves default view groups when do is called directly with omitted optional fields", async () => {
		const guide = makeArticle({ path: "info-digest/guide.md", title: "Guide" });
		const { cmd } = createCommand([guide]);

		await expect(
			cmd.do({ ctx, catalogName: "info-digest", articlePath: new Path("info-digest/guide.md") }),
		).resolves.toEqual([
			{
				group: null,
				groupBy: undefined,
				articles: [expect.objectContaining({ itemPath: "info-digest/guide.md" })],
			},
		]);
	});

	test("handles Bugsnag GET query without body through MainMiddleware with status 200 and no logged error", async () => {
		const articlePath = "info-digest/informacionnyy-daydzhest-1/rezultaty-pilotnykh-ispytaniy-platformy.md";
		const targetArticle = makeArticle({ path: articlePath, title: "Pilot" });
		const { cmd } = createCommand([], [targetArticle]);
		const logError = jest.fn();
		const app = {
			conf: {},
			logger: { logError },
		} as unknown as Application;

		let sentBody: unknown;
		const res = {
			statusCode: 0,
			headers: {},
			setHeader: jest.fn(),
			send: (body: unknown) => {
				sentBody = body;
			},
			end: jest.fn(),
		} as unknown as ApiResponse;

		const req = {
			headers: {},
			query: {
				catalogName: "info-digest",
				articlePath,
				pdf: "/x/../../../../../../../etc/passwd",
			},
			body: undefined,
		} as unknown as ApiRequest;

		const middleware = new MainMiddleware(getViewRenderData.path)
			.init({ app, commands: {} as CommandTree })
			.SetNext(
				new ApiMiddleware(async (apiReq, apiRes) => {
					const params = cmd.params(ctx, apiReq.query as Query, apiReq.body);
					const result = await cmd.do(params);
					apiUtils.sendJson(apiRes, result);
				}),
			);

		await middleware.Process(req, res);

		expect(logError).not.toHaveBeenCalled();
		expect(res.statusCode).toBe(200);
		expect(sentBody).toEqual([{ group: null, groupBy: undefined, articles: [] }]);
	});
});
