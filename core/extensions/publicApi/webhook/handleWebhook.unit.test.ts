/** @jest-environment node */
import { releasePull, tryAcquirePull } from "@core/AutoPull/PullDebounce";
import type { Workspace } from "@ext/workspace/Workspace";
import { handleWebhookPush } from "./handleWebhook";

const remote = "https://git.example.com/group/docs.git";

const pushInput = (branch: string) => ({
	headers: { "x-gitlab-event": "Push Hook", "x-gitlab-token": "test-secret" },
	rawBody: "",
	body: { ref: `refs/heads/${branch}`, project: { git_http_url: remote } },
});

const makeCatalog = (name: string, versions: string[], isBare = true, url = remote) => ({
	name,
	props: { versions },
	repo: {
		isBare,
		gvc: { getCurrentBranchName: async () => "master" },
		storage: { getUrl: async () => url },
	},
});

const push = async (branch: string, catalogs: ReturnType<typeof makeCatalog>[], expectedPulls: string[]) => {
	const workspace = {
		getAllCatalogs: () => new Map(catalogs.map((catalog) => [catalog.name, catalog])),
	} as unknown as Workspace;
	const { promise: ready, resolve } = Promise.withResolvers<void>();
	const pull = jest.fn(async (_catalog: unknown) => {
		if (pull.mock.calls.length >= expectedPulls.length) resolve();
		return "up-to-date" as const;
	});

	const result = await handleWebhookPush(pushInput(branch), workspace, { pull });

	expect(result.body).toMatchObject({ status: expectedPulls.length ? "accepted" : "ignored" });
	if (expectedPulls.length) await ready;
	const pulled = pull.mock.calls.map(([catalog]) => (catalog as ReturnType<typeof makeCatalog>).name);
	expect(pulled.sort()).toEqual([...expectedPulls].sort());
	return result.body;
};

describe("version branch webhooks", () => {
	const previousSecret = process.env.WEBHOOK_SECRET;

	beforeEach(() => {
		process.env.WEBHOOK_SECRET = "test-secret";
	});

	afterEach(() => {
		if (previousSecret === undefined) delete process.env.WEBHOOK_SECRET;
		else process.env.WEBHOOK_SECRET = previousSecret;
	});

	it.each([
		{ branch: "feature/new-version", isBare: true, accepted: true },
		{ branch: "feature/nested/new-version", isBare: true, accepted: true },
		{ branch: "unrelated", isBare: true, accepted: false },
		{ branch: "feature/new-version", isBare: false, accepted: false },
		{ branch: "master", isBare: false, accepted: true },
	])("handles $branch with isBare=$isBare", async ({ branch, isBare, accepted }) => {
		await push(branch, [makeCatalog(branch, ["feature/*"], isBare)], accepted ? [branch] : []);
	});

	it.each([
		{ branch: "feature/42", accepted: true },
		{ branch: "feature/foo", accepted: false },
	])("honors a POSIX character class for $branch", async ({ branch, accepted }) => {
		await push(branch, [makeCatalog("digits", ["feature/[[:digit:]]*"])], accepted ? ["digits"] : []);
	});

	it("updates a later catalog when the first catalog for the remote follows other branches", async () => {
		const catalogs = [makeCatalog("stable", ["stable/*"]), makeCatalog("features", ["feature/*"])];
		await expect(push("feature/foo", catalogs, ["features"])).resolves.toEqual({
			status: "accepted",
			catalog: "features",
		});
	});

	it("updates every catalog matching both the remote and the branch", async () => {
		const catalogs = [
			makeCatalog("other-remote", ["feature/*"], true, "https://git.example.com/group/other.git"),
			makeCatalog("features", ["feature/*"]),
			makeCatalog("also-features", ["refs/heads/feature/*"]),
		];
		await expect(push("feature/foo", catalogs, ["features", "also-features"])).resolves.toEqual({
			status: "accepted",
			catalog: "features",
			catalogs: ["features", "also-features"],
		});
	});

	it("retains an earlier matching push when a later branch stops matching before the pull", async () => {
		const catalog = makeCatalog("queued-versions", ["feature/*"]);
		const entries = new Map([[catalog.name, catalog]]);
		const workspace = { getAllCatalogs: () => entries } as unknown as Workspace;
		const { promise: pulled, resolve } = Promise.withResolvers<unknown>();
		const pull = jest.fn(async (current: unknown) => {
			resolve(current);
			return "up-to-date" as const;
		});

		expect(tryAcquirePull(catalog.name)).toBe(true);
		const reloaded = makeCatalog(catalog.name, ["feature/a"]);
		try {
			for (const branch of ["feature/a", "feature/b"]) {
				await expect(handleWebhookPush(pushInput(branch), workspace, { pull })).resolves.toMatchObject({
					body: { status: "accepted" },
				});
			}
			expect(pull).not.toHaveBeenCalled();
			entries.set(catalog.name, reloaded);
		} finally {
			releasePull(catalog.name);
		}
		await expect(pulled).resolves.toBe(reloaded);
		expect(pull).toHaveBeenCalledTimes(1);
	});
});
