import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type ApiRequest from "@core/Api/ApiRequest";
import type ApiResponse from "@core/Api/ApiResponse";
import { apiUtils } from "@core/Api/apiUtils";
import ApiMiddleware from "@core/Api/middleware/ApiMiddleware";
import { MainMiddleware } from "@core/Api/middleware/MainMiddleware";
import type Query from "@core/Api/Query";
import type Context from "@core/Context/Context";
import type Cookie from "@ext/cookie/Cookie";
import { SourceDataProvider } from "@ext/storage/logic/SourceDataProvider/logic/SourceDataProvider";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";
import setSourceData from "./setSourceData";

type MemoryCookie = Cookie & {
	setSpy: jest.Mock;
	store: Map<string, string>;
};

const createMemoryCookie = (): MemoryCookie => {
	const store = new Map<string, string>();
	const setSpy = jest.fn((name: string, value: string) => {
		store.set(name, value);
	});
	return {
		store,
		setSpy,
		set: setSpy,
		remove: jest.fn((name: string) => {
			store.delete(name);
		}),
		get: jest.fn((name: string) => store.get(name)),
		exist: jest.fn((name: string) => store.has(name)),
		getAllNames: jest.fn(() => Array.from(store.keys())),
	} as unknown as MemoryCookie;
};

const createHarness = () => {
	const currentOrDefault = jest.fn(async () => ({ path: () => "/ws" }));
	const wm = {
		hasWorkspace: jest.fn(() => true),
		maybeCurrent: jest.fn(() => ({ path: () => "/ws" })),
		currentOrDefault,
	} as unknown as WorkspaceManager;

	const provider = new SourceDataProvider(wm);
	const rp = {
		setSourceData: (ctx: Context, data: SourceData, workspaceId?: string) =>
			provider.withContext(ctx).updateSource(data, workspaceId),
	};

	const cmd = Object.create(setSourceData) as typeof setSourceData;
	Reflect.set(cmd, "_app", { wm, rp });

	const cookie = createMemoryCookie();
	const ctx = { cookie } as unknown as Context;

	return { cmd, ctx, cookie, wm, currentOrDefault, provider };
};

describe("storage/sourceData/setSourceData", () => {
	describe("valid source data", () => {
		test("stores GitLab source data with lowercased userEmail and returns storage key", async () => {
			const { cmd, ctx, cookie, currentOrDefault, provider } = createHarness();
			const body = {
				sourceType: SourceType.gitLab,
				domain: "gitlab.test",
				protocol: "https",
				token: "tok",
				userName: "Alice",
				userEmail: "Alice@Example.COM",
			};

			const params = cmd.params(ctx, {}, body);
			const result = await cmd.do(params);

			expect(result).toBe("gitlab.test");
			expect(currentOrDefault).toHaveBeenCalledTimes(1);
			expect(cookie.setSpy).toHaveBeenCalledTimes(1);
			expect(provider.withContext(ctx).getSourceByName("gitlab.test").raw).toMatchObject({
				sourceType: SourceType.gitLab,
				domain: "gitlab.test",
				userEmail: "alice@example.com",
			});
		});

		test("allows empty userEmail string for Git source data", async () => {
			const { cmd, ctx, cookie, provider } = createHarness();
			const body = {
				sourceType: SourceType.git,
				domain: "https://git.example.com/org/repo",
				token: "tok",
				userName: "Bot",
				userEmail: "",
			};

			const result = await cmd.do(cmd.params(ctx, {}, body));

			expect(result).toBe("git.example.com");
			expect(cookie.setSpy).toHaveBeenCalledTimes(1);
			expect(provider.withContext(ctx).getSourceByName("git.example.com").raw).toMatchObject({
				sourceType: SourceType.git,
				userEmail: "",
			});
		});

		test.each<[string, Record<string, unknown>, string]>([
			[
				"GitHub",
				{
					sourceType: SourceType.gitHub,
					domain: "github.com",
					token: "tok",
					userName: "octocat",
					userEmail: "octocat@example.com",
				},
				"github.com",
			],
			[
				"GitVerse",
				{
					sourceType: SourceType.gitVerse,
					domain: "gitverse.ru",
					token: "tok",
					userName: "gv",
					userEmail: "gv@example.com",
				},
				"gitverse.ru",
			],
			[
				"Gitea",
				{
					sourceType: SourceType.gitea,
					domain: "gitea.example.com",
					token: "tok",
					userName: "gt",
					userEmail: "gt@example.com",
				},
				"gitea.example.com",
			],
			[
				"Confluence Cloud",
				{
					sourceType: SourceType.confluenceCloud,
					domain: "https://team.atlassian.net",
					cloudId: "cloud-1",
					token: "tok",
					userName: "cc",
					userEmail: "cc@example.com",
				},
				"team.atlassian.net",
			],
			[
				"Confluence self-hosted server",
				{
					sourceType: SourceType.confluenceServer,
					domain: "https://wiki.example.com/confluence",
					token: "tok",
					userName: "cs",
					userEmail: "cs@example.com",
				},
				"wiki.example.com",
			],
			[
				"Notion",
				{
					sourceType: SourceType.notion,
					workspaceName: "My Workspace",
					workspaceId: "ws-1",
					token: "tok",
					userName: "nn",
					userEmail: "uid-1",
				},
				"My Workspace",
			],
		])("stores %s source data and returns expected storage name", async (_label, body, expectedName) => {
			const { cmd, ctx, cookie } = createHarness();

			const result = await cmd.do(cmd.params(ctx, {}, body));

			expect(result).toBe(expectedName);
			expect(cookie.setSpy).toHaveBeenCalledTimes(1);
		});
	});

	describe("invalid payloads", () => {
		test.each<[string, unknown]>([
			["undefined", undefined],
			["empty string", ""],
			["unknown", "unknown"],
			["__proto__", "__proto__"],
			["constructor", "constructor"],
			["toString", "toString"],
			["valueOf", "valueOf"],
			["number", 123],
			["array", ["GitLab"]],
		])(
			"returns empty string without touching workspace or cookie when sourceType is %s",
			async (_label, sourceType) => {
				const { cmd, ctx, cookie, currentOrDefault } = createHarness();
				const params = cmd.params(
					ctx,
					{},
					{
						userEmail: "a@b.c",
						domain: "gitlab.test",
						sourceType,
					},
				);

				await expect(cmd.do(params)).resolves.toBe("");
				expect(currentOrDefault).not.toHaveBeenCalled();
				expect(cookie.setSpy).not.toHaveBeenCalled();
			},
		);

		test.each<[string, unknown]>([
			["undefined", undefined],
			["null", null],
			["empty string", ""],
			["non-JSON string", "not-json"],
			["number", 123],
			["array", []],
			["ArrayBuffer", new ArrayBuffer(4)],
		])("returns empty string without touching workspace or cookie when body is %s", async (_label, body) => {
			const { cmd, ctx, cookie, currentOrDefault } = createHarness();
			const params = cmd.params(ctx, {}, body);

			await expect(cmd.do(params)).resolves.toBe("");
			expect(currentOrDefault).not.toHaveBeenCalled();
			expect(cookie.setSpy).not.toHaveBeenCalled();
		});

		test.each<[string, unknown]>([
			["undefined", undefined],
			["null", null],
			["number", 123],
			["object", {}],
		])("returns empty string when userEmail is %s", async (_label, userEmail) => {
			const { cmd, ctx, cookie, currentOrDefault } = createHarness();
			const params = cmd.params(
				ctx,
				{},
				{
					sourceType: SourceType.gitLab,
					domain: "gitlab.test",
					userEmail,
				},
			);

			await expect(cmd.do(params)).resolves.toBe("");
			expect(currentOrDefault).not.toHaveBeenCalled();
			expect(cookie.setSpy).not.toHaveBeenCalled();
		});

		test.each<[string, Record<string, unknown>]>([
			["GitLab missing domain", { sourceType: SourceType.gitLab, userEmail: "a@b.c" }],
			["GitLab empty domain", { sourceType: SourceType.gitLab, domain: "", userEmail: "a@b.c" }],
			["GitLab whitespace domain", { sourceType: SourceType.gitLab, domain: "   ", userEmail: "a@b.c" }],
			["GitLab numeric domain", { sourceType: SourceType.gitLab, domain: 123, userEmail: "a@b.c" }],
			["Git unparseable domain", { sourceType: SourceType.git, domain: "://", userEmail: "a@b.c" }],
			[
				"Confluence Cloud unparseable domain",
				{ sourceType: SourceType.confluenceCloud, domain: "://", userEmail: "a@b.c" },
			],
			["Notion missing workspaceName", { sourceType: SourceType.notion, userEmail: "a@b.c" }],
			[
				"Notion whitespace workspaceName",
				{ sourceType: SourceType.notion, workspaceName: "   ", userEmail: "a@b.c" },
			],
		])("returns empty string for invalid storage identifier (%s)", async (_label, body) => {
			const { cmd, ctx, cookie, currentOrDefault } = createHarness();
			const params = cmd.params(ctx, {}, body);

			await expect(cmd.do(params)).resolves.toBe("");
			expect(currentOrDefault).not.toHaveBeenCalled();
			expect(cookie.setSpy).not.toHaveBeenCalled();
		});
	});

	describe("body sanitization and direct do calls", () => {
		test("ignores spoofed ctx in body and uses request ctx", async () => {
			const { cmd, ctx, cookie } = createHarness();
			const otherCookie = createMemoryCookie();
			const otherCtx = { cookie: otherCookie } as unknown as Context;

			const params = cmd.params(
				ctx,
				{},
				{
					ctx: otherCtx,
					sourceType: SourceType.gitLab,
					domain: "gitlab.test",
					token: "tok",
					userName: "Alice",
					userEmail: "alice@example.com",
				},
			);

			const result = await cmd.do(params);

			expect(result).toBe("gitlab.test");
			expect(cookie.setSpy).toHaveBeenCalledTimes(1);
			expect(otherCookie.setSpy).not.toHaveBeenCalled();
		});

		test.each<[string, unknown]>([
			["null", null],
			["arbitrary object", { hacked: true }],
		])("ignores spoofed raw=%s in body and stores valid source data", async (_label, raw) => {
			const { cmd, ctx, cookie, provider } = createHarness();
			const params = cmd.params(
				ctx,
				{},
				{
					raw,
					sourceType: SourceType.gitLab,
					domain: "gitlab.test",
					token: "tok",
					userName: "Alice",
					userEmail: "alice@example.com",
				},
			);

			const result = await cmd.do(params);

			expect(result).toBe("gitlab.test");
			expect(cookie.setSpy).toHaveBeenCalledTimes(1);
			expect(provider.withContext(ctx).getSourceByName("gitlab.test").raw).toMatchObject({
				sourceType: SourceType.gitLab,
				domain: "gitlab.test",
				userEmail: "alice@example.com",
			});
		});

		test.each<[string, Record<string, unknown>]>([
			["missing sourceType", { domain: "gitlab.test", userEmail: "a@b.c" }],
			["unknown sourceType", { sourceType: "unknown", domain: "gitlab.test", userEmail: "a@b.c" }],
			["missing userEmail", { sourceType: SourceType.gitLab, domain: "gitlab.test" }],
			["missing domain", { sourceType: SourceType.gitLab, userEmail: "a@b.c" }],
			[
				"spoofed raw=null",
				{ sourceType: SourceType.gitLab, domain: "gitlab.test", userEmail: "a@b.c", raw: null },
			],
		])("returns empty string when do is called directly with %s", async (_label, input) => {
			const { cmd, ctx, cookie, currentOrDefault } = createHarness();

			await expect(cmd.do({ ctx, ...input } as never)).resolves.toBe("");
			expect(currentOrDefault).not.toHaveBeenCalled();
			expect(cookie.setSpy).not.toHaveBeenCalled();
		});
	});

	describe("MainMiddleware integration", () => {
		const runWithMiddleware = async (body: unknown) => {
			const { cmd, ctx, cookie, currentOrDefault } = createHarness();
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
				send: (payload: unknown) => {
					sentBody = payload;
				},
				end: jest.fn(),
			} as unknown as ApiResponse;

			const req = {
				headers: {},
				query: {},
				body,
			} as unknown as ApiRequest;

			const middleware = new MainMiddleware(setSourceData.path)
				.init({ app, commands: {} as CommandTree })
				.SetNext(
					new ApiMiddleware(async (apiReq, apiRes) => {
						const params = cmd.params(ctx, apiReq.query as Query, apiReq.body);
						const result = await cmd.do(params);
						apiUtils.sendPlainText(apiRes, result);
					}),
				);

			await middleware.Process(req, res);
			return { res, sentBody, logError, cookie, currentOrDefault };
		};

		test("handles missing body with status 200 and empty plain text without logging an error", async () => {
			const { res, sentBody, logError, cookie, currentOrDefault } = await runWithMiddleware(undefined);

			expect(logError).not.toHaveBeenCalled();
			expect(res.statusCode).toBe(200);
			expect(sentBody).toBe("");
			expect(currentOrDefault).not.toHaveBeenCalled();
			expect(cookie.setSpy).not.toHaveBeenCalled();
		});

		test("handles unknown sourceType body with status 200 and empty plain text without logging an error", async () => {
			const { res, sentBody, logError, cookie, currentOrDefault } = await runWithMiddleware({
				userEmail: "a@b.c",
				sourceType: "unknown",
			});

			expect(logError).not.toHaveBeenCalled();
			expect(res.statusCode).toBe(200);
			expect(sentBody).toBe("");
			expect(currentOrDefault).not.toHaveBeenCalled();
			expect(cookie.setSpy).not.toHaveBeenCalled();
		});
	});
});
