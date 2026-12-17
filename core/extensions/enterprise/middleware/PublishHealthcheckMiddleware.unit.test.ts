import type ApiRequest from "@core/Api/ApiRequest";
import type ApiResponse from "@core/Api/ApiResponse";
import type Middleware from "@core/Api/middleware/Middleware";
import checkPublishHealth from "@ext/git/core/GitPublish/logic/checkPublishHealth";
import { PublishHealthcheckCode, type PublishHealthcheckResult } from "@ext/git/core/GitPublish/PublishHealthcheck";
import PublishHealthcheckMiddleware from "./PublishHealthcheckMiddleware";

jest.mock("@core/Api/middleware/utils", () => ({
	buildContext: jest.fn(async () => ({ user: { type: "local" } })),
	getQueryParam: (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value),
	parseBody: (body: unknown) => (typeof body === "string" ? JSON.parse(body) : body),
}));
jest.mock("@ext/enterprise/utils/getWorkspaceEnterpriseConfig", () => ({
	getWorkspaceGesUrl: () => undefined,
}));
jest.mock("@ext/git/core/GitPublish/logic/checkPublishHealth", () => jest.fn());
jest.mock("@ext/healthcheck/logic/errorCheckLevels", () => ({
	findBlockingArticles: () => [],
	resolveErrorCheckLevels: () => ({}),
}));
jest.mock("@ext/localization/locale/translate", () => (key: string) => key);

const mockCheckPublishHealth = checkPublishHealth as jest.MockedFunction<typeof checkPublishHealth>;

const runMiddleware = async (
	healthcheck: PublishHealthcheckResult,
	filePaths: string[],
	stateConflictFiles: { path: string }[] = [],
) => {
	mockCheckPublishHealth.mockResolvedValue(healthcheck);
	const getState = jest.fn(async () => ({
		inner: {
			value: stateConflictFiles.length ? "stashConflict" : "default",
			data: { conflictFiles: stateConflictFiles },
		},
	}));
	const next = { Process: jest.fn(async () => undefined) } as unknown as Middleware;
	const middleware = new PublishHealthcheckMiddleware();
	const workspace = {
		config: async () => ({}),
		getContextlessCatalog: async () => ({ repo: { getState } }),
	};
	middleware.SetNext(next).init({ app: { wm: { current: () => workspace } } as never, commands: {} as never });

	const req = {
		body: JSON.stringify({ filePaths }),
		query: { catalogName: "docs" },
	} as unknown as ApiRequest;

	await middleware.Process(req, {} as ApiResponse);
	return { getState, next };
};

describe("PublishHealthcheckMiddleware", () => {
	afterEach(() => {
		jest.clearAllMocks();
	});

	it("allows publishing unrelated files around conflicts when canPublishAround is true", async () => {
		const { getState, next } = await runMiddleware(
			{
				canPublishAround: true,
				code: PublishHealthcheckCode.HasUnresolvedArticleConflicts,
				conflicts: [
					{ count: 1, path: "guide.md" },
					{ count: 1, kind: "file", path: "binary.png" },
				],
			},
			["other.md"],
		);

		expect(next.Process).toHaveBeenCalledTimes(1);
		expect(getState).not.toHaveBeenCalled();
	});

	it("blocks publishing a file conflict without re-reading repository state", async () => {
		const getState = jest.fn();
		mockCheckPublishHealth.mockResolvedValue({
			canPublishAround: true,
			code: PublishHealthcheckCode.HasGitConflicts,
			conflicts: [{ count: 1, kind: "file", path: "fallback.md" }],
		});
		const next = { Process: jest.fn() } as unknown as Middleware;
		const middleware = new PublishHealthcheckMiddleware();
		middleware.SetNext(next).init({
			app: {
				wm: {
					current: () => ({
						config: async () => ({}),
						getContextlessCatalog: async () => ({ repo: { getState } }),
					}),
				},
			} as never,
			commands: {} as never,
		});

		await expect(
			middleware.Process(
				{ body: JSON.stringify({ filePaths: ["fallback.md"] }), query: { catalogName: "docs" } } as never,
				{} as ApiResponse,
			),
		).rejects.toThrow("git.publish.error.has-conflicts-description");
		expect(getState).not.toHaveBeenCalled();
		expect(next.Process).not.toHaveBeenCalled();
	});

	it("falls back to reading repository state when conflicts is omitted", async () => {
		await expect(
			runMiddleware(
				{
					canPublishAround: true,
					code: PublishHealthcheckCode.HasGitConflicts,
				},
				["fallback.md"],
				[{ path: "fallback.md" }],
			),
		).rejects.toThrow("git.publish.error.has-conflicts-description");
	});

	it("blocks publishing a colliding sibling of a conflicted path in either direction", async () => {
		await expect(
			runMiddleware(
				{
					canPublishAround: true,
					code: PublishHealthcheckCode.HasUnresolvedArticleConflicts,
					conflicts: [{ count: 1, path: "guide.md" }],
				},
				["guide/_index.md"],
			),
		).rejects.toThrow("git.publish.error.has-conflicts-description");

		await expect(
			runMiddleware(
				{
					canPublishAround: true,
					code: PublishHealthcheckCode.HasGitConflicts,
					conflicts: [{ count: 1, kind: "file", path: "guide/_index.md" }],
				},
				["guide.md"],
			),
		).rejects.toThrow("git.publish.error.has-conflicts-description");
	});

	it("blocks publishing when canPublishAround is false or filePaths is empty", async () => {
		await expect(
			runMiddleware(
				{
					canPublishAround: false,
					code: PublishHealthcheckCode.HasUnresolvedArticleConflicts,
					conflicts: [{ count: 1, path: "guide.md" }],
				},
				["other.md"],
			),
		).rejects.toThrow("git.publish.error.has-conflicts-description");

		await expect(
			runMiddleware(
				{
					canPublishAround: true,
					code: PublishHealthcheckCode.HasGitConflicts,
					conflicts: [{ count: 1, kind: "file", path: "guide.md" }],
				},
				[],
			),
		).rejects.toThrow("git.publish.error.has-conflicts-description");
	});
});
