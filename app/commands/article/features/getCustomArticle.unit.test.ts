import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type ApiRequest from "@core/Api/ApiRequest";
import type ApiResponse from "@core/Api/ApiResponse";
import { apiUtils } from "@core/Api/apiUtils";
import ApiMiddleware from "@core/Api/middleware/ApiMiddleware";
import { MainMiddleware } from "@core/Api/middleware/MainMiddleware";
import type Query from "@core/Api/Query";
import type Context from "@core/Context/Context";
import CustomArticlePresenter from "@core/SitePresenter/CustomArticlePresenter";
import getCustomArticle from "./getCustomArticle";

const mockTree = { type: "doc", content: [] };

const createCommand = () => {
	const presenter = new CustomArticlePresenter();
	const getArticleSpy = jest.spyOn(presenter, "getArticle");
	const parse = jest.fn(async () => ({ tree: mockTree }));
	const cmd = Object.create(getCustomArticle) as typeof getCustomArticle;
	Reflect.set(cmd, "_app", {
		customArticlePresenter: presenter,
		parser: { parse },
	});
	return { cmd, getArticleSpy, parse };
};

describe("article/features/getCustomArticle", () => {
	const ctx = {} as Context;

	test.each(["welcome", "403", "Article404", "Catalog404", "500"] as const)(
		"returns rendered custom article for valid name %s",
		async (name) => {
			const { cmd, parse } = createCommand();
			const params = cmd.params(ctx, { name }, name === "500" ? { path: "a/b.md" } : undefined);

			const result = await cmd.do(params);

			expect(parse).toHaveBeenCalledTimes(1);
			expect(result).toEqual({
				title: expect.any(String),
				content: JSON.stringify(mockTree),
			});
			if (name === "welcome") {
				expect(result?.title).toBe("");
			}
		},
	);

	test.each<[string, unknown]>([
		["missing", undefined],
		["empty", ""],
		["unknown", "unknown"],
		["__proto__", "__proto__"],
		["constructor", "constructor"],
		["toString", "toString"],
		["array", ["welcome"]],
	])("returns null without throwing when query name is %s", async (_label, rawName) => {
		const { cmd, getArticleSpy } = createCommand();
		const params = cmd.params(ctx, { name: rawName } as unknown as Query, undefined);

		await expect(cmd.do(params)).resolves.toBeNull();
		expect(getArticleSpy).not.toHaveBeenCalled();
	});

	test("returns null when do is called directly with an unknown name", async () => {
		const { cmd, getArticleSpy } = createCommand();

		await expect(cmd.do({ name: "unknown" as never, props: undefined })).resolves.toBeNull();
		expect(getArticleSpy).not.toHaveBeenCalled();
	});

	test("handles missing name through MainMiddleware with status 200 and null body without logging an error", async () => {
		const { cmd } = createCommand();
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
				path: "/x/../../../../../../../etc/passwd",
			},
			body: undefined,
		} as unknown as ApiRequest;

		const middleware = new MainMiddleware(getCustomArticle.path).init({ app, commands: {} as CommandTree }).SetNext(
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
	});
});
