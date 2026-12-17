import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type ApiRequest from "@core/Api/ApiRequest";
import type ApiResponse from "@core/Api/ApiResponse";
import ApiMiddleware from "@core/Api/middleware/ApiMiddleware";
import { MainMiddleware } from "@core/Api/middleware/MainMiddleware";
import type Query from "@core/Api/Query";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import ErrorType from "@ext/errorHandlers/model/ErrorTypes";
import UiLanguage from "@ext/localization/core/model/UiLanguage";
import t from "@ext/localization/locale/translate";
import type ChatBotSearcher from "@ext/serach/ChatBotSearcher";
import type Searcher from "@ext/serach/Searcher";
import SearcherManager from "@ext/serach/SearcherManager";
import { makeCitationPlaceholder } from "@ext/serach/types";
import chat from "./chat";

const createStubSearcher = (): Searcher => ({
	progress: async function* () {
		yield { type: "done" };
	},
	updateIndex: async () => {},
	search: async () => [],
	indexVersion: async () => 1,
});

const createCommand = (chatBotSearcher?: ChatBotSearcher) => {
	const wmCurrent = jest.fn(() => ({
		getAllCatalogs: () => new Map(),
		getContextlessCatalog: async () => undefined,
	}));
	const searcherManager = new SearcherManager(createStubSearcher(), chatBotSearcher);
	const cmd = Object.create(chat) as typeof chat;
	Reflect.set(cmd, "_app", {
		wm: { current: wmCurrent },
		searcherManager,
	});
	return { cmd, wmCurrent };
};

describe("search/chat", () => {
	test("handles uninitialized chatbot through MainMiddleware with DefaultError and without logging an error", async () => {
		const { cmd, wmCurrent } = createCommand(undefined);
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
			query: {},
			body: undefined,
		} as unknown as ApiRequest;

		const ctx = { ui: UiLanguage.ru } as Context;

		const middleware = new MainMiddleware(chat.path).init({ app, commands: {} as CommandTree }).SetNext(
			new ApiMiddleware(async (apiReq, apiRes) => {
				const params = cmd.params(ctx, apiReq.query as Query, apiReq.body);
				await cmd.do(params);
				apiRes.end();
			}),
		);

		await middleware.Process(req, res);

		expect(logError).not.toHaveBeenCalled();
		expect(wmCurrent).not.toHaveBeenCalled();
		expect(res.statusCode).toBe(500);
		expect(sentBody).toEqual({
			isWarning: false,
			message: t("search.ai-search-error", UiLanguage.ru),
			stack: undefined,
			cause: null,
			props: expect.objectContaining({
				errorCode: "default",
				showCause: false,
				logCause: false,
				messageTemplate: { key: "search.ai-search-error", values: {} },
				titleTemplate: { key: "search.ai-search-error-title", values: {} },
			}),
			title: t("search.ai-search-error-title", UiLanguage.ru),
			icon: undefined,
			type: ErrorType.Default,
		});
	});

	test("throws localized DefaultError when chatbot searcher is not initialized", async () => {
		const { cmd, wmCurrent } = createCommand(undefined);
		const ctx = { ui: UiLanguage.en } as Context;
		const params = cmd.params(ctx, { query: "test" }, undefined);

		let caught: unknown;
		try {
			await cmd.do(params);
		} catch (error) {
			caught = error;
		}

		expect(wmCurrent).not.toHaveBeenCalled();
		expect(caught).toBeInstanceOf(DefaultError);
		const defaultError = caught as DefaultError;
		expect(defaultError.message).toBe(t("search.ai-search-error", UiLanguage.en));
		expect(defaultError.title).toBe(t("search.ai-search-error-title", UiLanguage.en));
		expect(defaultError.cause).toBeNull();
		expect(defaultError.props).toEqual(
			expect.objectContaining({
				errorCode: "default",
				showCause: false,
				logCause: false,
				messageTemplate: { key: "search.ai-search-error", values: {} },
				titleTemplate: { key: "search.ai-search-error-title", values: {} },
			}),
		);
	});

	test("streams NDJSON text and article citations when chatbot searcher is initialized", async () => {
		const search = jest.fn(async () =>
			(async function* () {
				yield { type: "text" as const, text: "Answer " };
				yield {
					type: "articleRef" as const,
					article: {
						logicPath: "docs/a",
						ref: { path: new Path("docs/a.md") },
					} as Article,
				};
			})(),
		);
		const chatBotSearcher: ChatBotSearcher = {
			checkConnection: async () => true,
			search: search as unknown as ChatBotSearcher["search"],
		};
		const { cmd } = createCommand(chatBotSearcher);
		const ctx = { ui: UiLanguage.en, user: null } as unknown as Context;
		const params = cmd.params(ctx, { query: "hello", currentArticle: "docs/b.md" }, undefined);

		const result = await cmd.do(params);

		expect(result.mime).toBe("application/x-ndjson");
		const chunks: string[] = [];
		for await (const chunk of result.iterator) {
			chunks.push(chunk);
		}
		expect(chunks).toEqual([
			`${JSON.stringify({ type: "text", text: "Answer " })}\n`,
			`${JSON.stringify({ type: "text", text: makeCitationPlaceholder(1, "docs/a", "./a.md") })}\n`,
		]);
	});
});
