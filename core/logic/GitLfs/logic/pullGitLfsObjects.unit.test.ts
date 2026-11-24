import Path from "@core/FileProvider/Path/Path";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { pullGitLfsObjects } from "./pullGitLfsObjects";

const makeCatalog = (pullLfsObjects: jest.Mock) =>
	({
		repo: {
			gvc: { pullLfsObjects },
			path: new Path("/repo"),
			storage: {
				getSourceName: jest.fn().mockResolvedValue("origin"),
				getType: jest.fn().mockResolvedValue(SourceType.git),
			},
		},
		deref: { isFpReadOnly: false },
	}) as never;

describe("pullGitLfsObjects", () => {
	it("pulls repo-relative paths using request source data", async () => {
		const pullLfsObjects = jest.fn().mockResolvedValue(undefined);
		const getSourceData = jest.fn().mockReturnValue({ token: "tok" } as GitSourceData);

		await pullGitLfsObjects({
			catalog: makeCatalog(pullLfsObjects),
			ctx: { user: { isLogged: true } } as never,
			paths: [new Path("assets/logo.png")],
			rp: { getSourceData } as never,
		});

		expect(getSourceData).toHaveBeenCalledWith({ user: { isLogged: true } }, "origin");
		expect(pullLfsObjects).toHaveBeenCalledWith({ token: "tok" }, [new Path("assets/logo.png")], true, undefined);
	});

	it("passes scope through and disables checkout for scoped pulls", async () => {
		const pullLfsObjects = jest.fn().mockResolvedValue(undefined);
		const getSourceData = jest.fn().mockReturnValue({ token: "tok" } as GitSourceData);

		await pullGitLfsObjects({
			catalog: makeCatalog(pullLfsObjects),
			ctx: { user: { isLogged: true } } as never,
			paths: [new Path("assets/logo.png")],
			rp: { getSourceData } as never,
			scope: { commit: "abc123" },
		});

		expect(pullLfsObjects).toHaveBeenCalledWith({ token: "tok" }, [new Path("assets/logo.png")], false, {
			commit: "abc123",
		});
	});

	it("treats HEAD scope as an unscoped pull", async () => {
		const pullLfsObjects = jest.fn().mockResolvedValue(undefined);
		const getSourceData = jest.fn().mockReturnValue({ token: "tok" } as GitSourceData);

		await pullGitLfsObjects({
			catalog: makeCatalog(pullLfsObjects),
			ctx: { user: { isLogged: true } } as never,
			paths: [new Path("assets/logo.png")],
			rp: { getSourceData } as never,
			scope: "HEAD",
		});

		expect(pullLfsObjects).toHaveBeenCalledWith({ token: "tok" }, [new Path("assets/logo.png")], true, undefined);
	});
});

describe("pullGitLfsObjects with the portal's own credentials", () => {
	type ServerToken = "WEBHOOK_TOKEN" | "AUTO_PULL_TOKEN";
	const original: Partial<Record<ServerToken, string>> = {
		WEBHOOK_TOKEN: process.env.WEBHOOK_TOKEN,
		AUTO_PULL_TOKEN: process.env.AUTO_PULL_TOKEN,
	};

	const setTokens = (tokens: Partial<Record<ServerToken, string>>) => {
		for (const name of ["WEBHOOK_TOKEN", "AUTO_PULL_TOKEN"] as const) {
			if (tokens[name] === undefined) delete process.env[name];
			else process.env[name] = tokens[name];
		}
	};

	afterEach(() => setTokens(original));

	const pullAsAnonymousReader = async () => {
		const pullLfsObjects = jest.fn().mockResolvedValue(undefined);
		const pulled = await pullGitLfsObjects({
			catalog: makeCatalog(pullLfsObjects),
			ctx: { user: { isLogged: false } } as never,
			paths: [new Path("assets/logo.png")],
			rp: { getSourceData: jest.fn().mockReturnValue(null) } as never,
		});
		const [sourceData] = pullLfsObjects.mock.calls.map(([data]: [GitSourceData]) => data);
		return { pulled, token: sourceData?.token };
	};

	it("pulls with WEBHOOK_TOKEN on a portal that updates by webhook only", async () => {
		setTokens({ WEBHOOK_TOKEN: "webhook-token" });

		expect(await pullAsAnonymousReader()).toEqual({ pulled: true, token: "webhook-token" });
	});

	it("prefers WEBHOOK_TOKEN over AUTO_PULL_TOKEN, as the webhook pull does", async () => {
		setTokens({ WEBHOOK_TOKEN: "webhook-token", AUTO_PULL_TOKEN: "auto-pull-token" });

		expect(await pullAsAnonymousReader()).toEqual({ pulled: true, token: "webhook-token" });
	});

	it("falls back to AUTO_PULL_TOKEN when WEBHOOK_TOKEN is unset", async () => {
		setTokens({ AUTO_PULL_TOKEN: "auto-pull-token" });

		expect(await pullAsAnonymousReader()).toEqual({ pulled: true, token: "auto-pull-token" });
	});

	it("does not pull without any server token", async () => {
		setTokens({});

		expect(await pullAsAnonymousReader()).toEqual({ pulled: false, token: undefined });
	});
});
