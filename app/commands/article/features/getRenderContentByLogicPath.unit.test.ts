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
import { ContentLanguage } from "@ext/localization/core/model/Language";
import type { JSONContent } from "@tiptap/core";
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

const createCommand = () => {
	const tree: JSONContent = {
		type: "doc",
		content: [{ type: "paragraph", content: [{ type: "text", text: "Body" }] }],
	};
	const article = {
		props: {},
		ref: { path: new Path("info-digest/guide.md") },
		getTitle: () => "Guide",
		parsed: { tree },
		parsedContent: {
			read: async (fn: (p: { tree: typeof tree }) => unknown) => fn({ tree }),
		},
	};
	const findArticle = jest.fn(() => article);
	const catalog = {
		name: "info-digest",
		props: { supportedLanguages: [ContentLanguage.ru, ContentLanguage.en] },
		findArticle,
	};
	const getCatalog = jest.fn(async (name: string) => (name === "info-digest" ? catalog : null));
	const current = jest.fn(() => ({ getCatalog }));

	const cmd = Object.create(getRenderContentByLogicPath) as typeof getRenderContentByLogicPath;
	Reflect.set(cmd, "_app", {
		parser: {},
		parserContextFactory: {},
		wm: { current },
	});

	return { cmd, tree, findArticle, getCatalog, current };
};

describe("article/features/getRenderContentByLogicPath", () => {
	const ctx = {
		user: {
			isLogged: false,
			workspacePermission: { someEnough: () => true },
			catalogPermission: { enough: () => true },
		},
	} as unknown as Context;

	test("renders localized article content for valid catalogName and logicPath", async () => {
		const { cmd, tree, findArticle, getCatalog } = createCommand();
		const params = cmd.params(ctx, { catalogName: "info-digest", logicPath: "info-digest/en/guide" }, undefined);

		const result = await cmd.do(params);

		expect(getCatalog).toHaveBeenCalledWith("info-digest", ctx);
		expect(findArticle).toHaveBeenCalledWith("info-digest/guide", []);
		expect(result).toEqual({
			title: "Guide",
			content: tree,
			questions: {},
			articlePath: "info-digest/guide.md",
			catalogName: "info-digest",
			breadcrumbs: [],
		});
	});

	test.each<[string, unknown]>([
		["missing", undefined],
		["empty", ""],
		["array", ["info-digest/a"]],
		["null", null],
		["number", 123],
	])("returns null without calling workspace when query logicPath is %s", async (_label, rawLogicPath) => {
		const { cmd, current, getCatalog, findArticle } = createCommand();
		const params = cmd.params(
			ctx,
			{ catalogName: "info-digest", logicPath: rawLogicPath } as unknown as Query,
			undefined,
		);

		await expect(cmd.do(params)).resolves.toBeNull();
		expect(current).not.toHaveBeenCalled();
		expect(getCatalog).not.toHaveBeenCalled();
		expect(findArticle).not.toHaveBeenCalled();
	});

	test.each<[string, unknown]>([
		["missing", undefined],
		["empty", ""],
		["array", ["info-digest"]],
		["null", null],
	])("returns null without calling workspace when query catalogName is %s", async (_label, rawCatalogName) => {
		const { cmd, current, getCatalog, findArticle } = createCommand();
		const params = cmd.params(
			ctx,
			{ catalogName: rawCatalogName, logicPath: "info-digest/a" } as unknown as Query,
			undefined,
		);

		await expect(cmd.do(params)).resolves.toBeNull();
		expect(current).not.toHaveBeenCalled();
		expect(getCatalog).not.toHaveBeenCalled();
		expect(findArticle).not.toHaveBeenCalled();
	});

	test.each<[string, { catalogName?: string; logicPath?: string }]>([
		["missing logicPath", { catalogName: "info-digest", logicPath: undefined }],
		["empty logicPath", { catalogName: "info-digest", logicPath: "" }],
		["missing catalogName", { catalogName: undefined, logicPath: "info-digest/a" }],
	])("returns null when do is called directly with %s", async (_label, input) => {
		const { cmd, current, getCatalog, findArticle } = createCommand();

		await expect(cmd.do({ ctx, ...input } as never)).resolves.toBeNull();
		expect(current).not.toHaveBeenCalled();
		expect(getCatalog).not.toHaveBeenCalled();
		expect(findArticle).not.toHaveBeenCalled();
	});

	test("handles missing logicPath through MainMiddleware with status 200 and null body without logging an error", async () => {
		const { cmd, getCatalog } = createCommand();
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
				articlePath: "info-digest/informacionnyy-daydzhest-1/rezultaty-pilotnykh-ispytaniy-platformy.md",
				catalogName: "info-digest",
				image: "/x/../../../../../../../etc/passwd",
			},
			body: undefined,
		} as unknown as ApiRequest;

		const middleware = new MainMiddleware(getRenderContentByLogicPath.path)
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
		expect(sentBody).toBeNull();
		expect(getCatalog).not.toHaveBeenCalled();
	});
});
