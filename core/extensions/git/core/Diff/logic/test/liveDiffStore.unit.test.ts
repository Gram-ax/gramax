/** biome-ignore-all lint/style/useNamingConvention: __esModule is the jest default-export mock convention */
jest.mock("@core-ui/ApiServices/FetchService", () => ({ __esModule: true, default: { fetch: jest.fn() } }));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	__esModule: true,
	default: { notify: jest.fn() },
}));
jest.mock("@ext/errorHandlers/logic/DefaultError", () => ({
	__esModule: true,
	default: class DefaultError extends Error {},
}));
jest.mock("@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService", () => ({
	__esModule: true,
	default: { addListener: jest.fn(), removeListener: jest.fn() },
}));
jest.mock("@ext/git/actions/Publish/logic/PublishEmitter", () => ({
	PublishEmitter: { events: { on: jest.fn(), off: jest.fn() } },
}));
jest.mock("@ext/git/actions/Sync/logic/SyncService", () => ({
	__esModule: true,
	default: { events: { on: jest.fn(), off: jest.fn() } },
}));
jest.mock("@ext/localization/locale/translate", () => ({ __esModule: true, default: (key: string) => key }));

import FetchService from "@core-ui/ApiServices/FetchService";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import BranchUpdaterService from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import OnBranchUpdateCaller from "@ext/git/actions/Branch/BranchUpdaterService/model/OnBranchUpdateCaller";
import {
	getLiveDiffState,
	getStoredMarkdownMode,
	setLiveDiffState,
	setStoredMarkdownMode,
} from "@ext/git/core/Diff/components/store/DiffPreferenceStore";
import {
	disableLiveDiff,
	enableLiveDiff,
	invalidateLiveDiff,
	isLiveDiffPage,
	resetLiveDiffForTests,
	setLiveDiffWorkspace,
	useLiveDiffStore,
} from "@ext/git/core/Diff/logic/live/liveDiffStore";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

type Deferred = { resolve: (value: unknown) => void; reject: (error: unknown) => void };
const fetchMock = FetchService.fetch as jest.Mock;

const deferredFetch = () => {
	const deferred = {} as Deferred;
	fetchMock.mockImplementationOnce(
		() => new Promise((resolve, reject) => Object.assign(deferred, { resolve, reject })),
	);
	return deferred;
};

const response = (status: FileStatus, tree: unknown = { type: "doc" }, oldPath?: string) => ({
	sideBarData: {
		pathname: "/cat/a",
		isResource: false,
		data: { status, filePath: { path: "a.md", oldPath: oldPath ?? "a.md" } },
	},
	scope: null,
	oldScope: "HEAD",
	baseline: tree ? { content: "", tree } : null,
});

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

const router = (path = "/cat/a") => {
	const query: Record<string, string | undefined> = {};
	return {
		path,
		query,
		pushQuery: jest.fn((next: Record<string, string | undefined>) => Object.assign(query, next)),
		setPreventNextPushRefresh: jest.fn(),
	};
};
const setLocation = (pathname: string) => window.history.pushState({}, "", pathname);
const apiUrlCreator = {
	getArticleDiffUrl: jest.fn(() => "article-diff"),
	getVersionControlDiffItemContentUrl: jest.fn(() => "item-content"),
};

const input = (r = router(), extra: Record<string, unknown> = {}) =>
	({ catalogName: "cat", articlePath: "cat/a.md", oldScope: "HEAD", apiUrlCreator, router: r, ...extra }) as never;

beforeEach(() => {
	resetLiveDiffForTests();
	setLocation("/cat/a");
	fetchMock.mockReset();
	(ErrorConfirmService.notify as jest.Mock).mockReset();
	apiUrlCreator.getArticleDiffUrl.mockClear();
	apiUrlCreator.getVersionControlDiffItemContentUrl.mockClear();
});

describe("liveDiff session", () => {
	it("turns on from the command, syncs the address without a page refresh, and serves the cache next time", async () => {
		const r = router();
		fetchMock.mockResolvedValueOnce(ok(response(FileStatus.modified)));
		await enableLiveDiff(input(r));

		const session = useLiveDiffStore.getState().session;
		expect(session?.status).toBe("on");
		expect(session?.baseline?.tree).toEqual({ type: "doc" });
		expect(getLiveDiffState()).toEqual({
			liveDiffEnabled: true,
			liveOldScope: "HEAD",
			liveCatalogName: "cat",
		});
		expect(r.pushQuery).not.toHaveBeenCalled();

		disableLiveDiff(r as never);
		expect(useLiveDiffStore.getState().session).toBeNull();
		expect(getLiveDiffState()).toEqual({
			liveDiffEnabled: false,
			liveOldScope: undefined,
			liveCatalogName: undefined,
		});

		await enableLiveDiff(input(r));
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(useLiveDiffStore.getState().session?.status).toBe("on");
	});

	it("ignores an answer that arrives after the mode was switched off", async () => {
		const r = router();
		const deferred = deferredFetch();
		const enabling = enableLiveDiff(input(r));
		expect(useLiveDiffStore.getState().session?.status).toBe("loading");

		disableLiveDiff(r as never);
		deferred.resolve(ok(response(FileStatus.modified)));
		await enabling;

		expect(useLiveDiffStore.getState().session).toBeNull();
	});

	it("drops article A's answer when article B was requested meanwhile", async () => {
		const r = router();
		const first = deferredFetch();
		const enablingA = enableLiveDiff(input(r));
		fetchMock.mockResolvedValueOnce(ok(response(FileStatus.current)));
		await enableLiveDiff(input(r, { articlePath: "cat/b.md" }));
		expect(useLiveDiffStore.getState().session?.articlePath).toBe("cat/b.md");

		first.resolve(ok(response(FileStatus.modified)));
		await enablingA;
		expect(useLiveDiffStore.getState().session?.articlePath).toBe("cat/b.md");
		expect(useLiveDiffStore.getState().session?.status).toBe("on");
	});

	it("does not touch the address when it already carries the mode on a commit scope", async () => {
		const r = router();
		Object.assign(r.query, { diff: "1", oldScope: "HEAD", scope: "commit-abc" });
		fetchMock.mockResolvedValueOnce(ok(response(FileStatus.modified)));
		await enableLiveDiff(input(r, { scope: "commit-abc" }));
		expect(r.pushQuery).not.toHaveBeenCalled();
		expect(r.setPreventNextPushRefresh).not.toHaveBeenCalled();
	});

	it.each([
		["a new file", response(FileStatus.new, null)],
		["a deleted file", response(FileStatus.delete, null)],
		["a missing article", { sideBarData: null, baseline: null }],
	])("falls back to the store diff state for %s", async (_, body) => {
		setLiveDiffState(false, undefined);
		const r = router();
		fetchMock.mockResolvedValueOnce(ok(body));
		await enableLiveDiff(input(r));
		expect(useLiveDiffStore.getState().session).toBeNull();
		expect(r.pushQuery).not.toHaveBeenCalled();
		expect(getLiveDiffState()).toEqual({
			liveDiffEnabled: true,
			liveOldScope: "HEAD",
			liveCatalogName: "cat",
		});
	});

	it("switches to stored markdown mode when the old side has no tree", async () => {
		setStoredMarkdownMode(false);
		setLiveDiffState(false, undefined);
		const r = router();
		fetchMock.mockResolvedValueOnce(ok(response(FileStatus.modified, null)));
		await enableLiveDiff(input(r));
		expect(useLiveDiffStore.getState().session).toBeNull();
		expect(r.pushQuery).not.toHaveBeenCalled();
		expect(getLiveDiffState()).toEqual({
			liveDiffEnabled: true,
			liveOldScope: "HEAD",
			liveCatalogName: "cat",
		});
		expect(getStoredMarkdownMode()).toBe(true);
	});

	it("keeps the document and reports the error when the old side fails to load", async () => {
		const r = router();
		fetchMock.mockResolvedValueOnce({ ok: false, status: 500 });
		await enableLiveDiff(input(r));
		expect(useLiveDiffStore.getState().session?.status).toBe("error");
		expect(ErrorConfirmService.notify).toHaveBeenCalledTimes(1);
		expect(r.pushQuery).not.toHaveBeenCalled();
	});

	it("drops the mode from the address when the old side fails to load by link", async () => {
		const r = router();
		Object.assign(r.query, { diff: "1", oldScope: "HEAD", mode: "markdown" });
		fetchMock.mockResolvedValueOnce({ ok: false, status: 500 });
		await enableLiveDiff(input(r));
		expect(useLiveDiffStore.getState().session?.status).toBe("error");
		expect(r.setPreventNextPushRefresh).toHaveBeenCalledWith(true);
		expect(r.pushQuery).toHaveBeenCalledWith({
			mode: "markdown",
			diff: undefined,
			oldScope: undefined,
			scope: undefined,
		});
	});

	it("fetches only the old side when the page already brought the metadata", async () => {
		const r = router();
		const known = {
			sideBarData: response(FileStatus.rename, undefined, "old.md").sideBarData,
			scope: null,
			oldScope: "HEAD",
		};
		fetchMock.mockResolvedValueOnce(ok({ content: "", tree: { type: "doc" } }));
		await enableLiveDiff(input(r, { known }));
		expect(apiUrlCreator.getVersionControlDiffItemContentUrl).toHaveBeenCalledWith("HEAD", "old.md", false);
		expect(apiUrlCreator.getArticleDiffUrl).not.toHaveBeenCalled();
		expect(useLiveDiffStore.getState().session?.status).toBe("on");
	});

	it("forgets the cache after an invalidating event and re-requests an answer started before it", async () => {
		const r = router();
		fetchMock.mockResolvedValueOnce(ok(response(FileStatus.modified)));
		await enableLiveDiff(input(r));
		disableLiveDiff(r as never);

		invalidateLiveDiff();
		const deferred = deferredFetch();
		const enabling = enableLiveDiff(input(r));
		invalidateLiveDiff();
		fetchMock.mockResolvedValueOnce(ok(response(FileStatus.modified)));
		deferred.resolve(ok(response(FileStatus.modified)));
		await enabling;

		expect(fetchMock).toHaveBeenCalledTimes(3);
		expect(useLiveDiffStore.getState().session?.status).toBe("on");
	});

	it("re-requests after an error of a request that the invalidation had already outdated", async () => {
		const r = router();
		const deferred = deferredFetch();
		const enabling = enableLiveDiff(input(r));
		invalidateLiveDiff();
		fetchMock.mockResolvedValueOnce(ok(response(FileStatus.modified)));
		deferred.reject(new Error("aborted"));
		await enabling;

		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(useLiveDiffStore.getState().session?.status).toBe("on");
		expect(ErrorConfirmService.notify).not.toHaveBeenCalled();
	});

	it("does not let a request of a closed session join a new session of the same key", async () => {
		const r = router();
		const first = deferredFetch();
		const enablingA = enableLiveDiff(input(r));
		disableLiveDiff(r as never);
		const second = deferredFetch();
		const enablingB = enableLiveDiff(input(r));

		first.resolve(ok(response(FileStatus.modified)));
		await enablingA;
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(useLiveDiffStore.getState().session?.status).toBe("loading");

		second.resolve(ok(response(FileStatus.modified)));
		await enablingB;
		expect(useLiveDiffStore.getState().session?.status).toBe("on");
		expect(ErrorConfirmService.notify).not.toHaveBeenCalled();
	});

	it("drops an answer that lands after the user moved to another route", async () => {
		const r = router("/cat/a");
		const deferred = deferredFetch();
		const enabling = enableLiveDiff(input(r));
		setLocation("/cat/b");
		deferred.resolve(ok(response(FileStatus.modified)));
		await enabling;

		expect(useLiveDiffStore.getState().session).toBeNull();
		expect(r.pushQuery).not.toHaveBeenCalled();
		expect(r.setPreventNextPushRefresh).not.toHaveBeenCalled();
	});
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("liveDiff after publish, sync or discard", () => {
	it("re-requests the old side of the open session and replaces it in place", async () => {
		const r = router();
		fetchMock.mockResolvedValueOnce(ok(response(FileStatus.modified)));
		await enableLiveDiff(input(r));
		const before = useLiveDiffStore.getState().session;

		fetchMock.mockResolvedValueOnce(ok(response(FileStatus.current, { type: "doc", content: [] })));
		invalidateLiveDiff();
		await flush();

		const session = useLiveDiffStore.getState().session;
		expect(session?.id).toBe(before?.id);
		expect(session?.status).toBe("on");
		expect(session?.baseline?.tree).toEqual({ type: "doc", content: [] });
		expect(session?.data?.sideBarData.data.status).toBe(FileStatus.current);
		expect(apiUrlCreator.getArticleDiffUrl).toHaveBeenLastCalledWith(undefined, "HEAD");
	});

	it("keeps only the answer of the latest of two quick invalidations", async () => {
		const r = router();
		fetchMock.mockResolvedValueOnce(ok(response(FileStatus.modified)));
		await enableLiveDiff(input(r));

		const first = deferredFetch();
		invalidateLiveDiff();
		fetchMock.mockResolvedValueOnce(ok(response(FileStatus.modified, { type: "doc", content: ["second"] })));
		invalidateLiveDiff();
		await flush();
		first.resolve(ok(response(FileStatus.modified, { type: "doc", content: ["first"] })));
		await flush();

		expect(useLiveDiffStore.getState().session?.baseline?.tree).toEqual({ type: "doc", content: ["second"] });
	});

	it("turns the mode off when the article is gone after the update", async () => {
		const r = router();
		fetchMock.mockResolvedValueOnce(ok(response(FileStatus.modified)));
		await enableLiveDiff(input(r));
		r.pushQuery.mockClear();

		fetchMock.mockResolvedValueOnce(ok({ sideBarData: null, baseline: null }));
		invalidateLiveDiff();
		await flush();

		expect(useLiveDiffStore.getState().session).toBeNull();
		expect(getLiveDiffState()).toEqual({
			liveDiffEnabled: false,
			liveOldScope: undefined,
			liveCatalogName: undefined,
		});
		expect(ErrorConfirmService.notify).not.toHaveBeenCalled();
	});

	it("turns the mode off and reports when the old side fails to reload", async () => {
		const r = router();
		fetchMock.mockResolvedValueOnce(ok(response(FileStatus.modified)));
		await enableLiveDiff(input(r));

		fetchMock.mockResolvedValueOnce({ ok: false, status: 500 });
		invalidateLiveDiff();
		await flush();

		expect(useLiveDiffStore.getState().session).toBeNull();
		expect(ErrorConfirmService.notify).toHaveBeenCalledTimes(1);
	});

	it("leaves a revision session alone: both of its sides are commits", async () => {
		const r = router();
		fetchMock.mockResolvedValueOnce(ok(revisionResponse()));
		await enableLiveDiff(input(r, { scope: "commit-x", oldScope: undefined }));

		invalidateLiveDiff();
		await flush();

		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(useLiveDiffStore.getState().session?.status).toBe("on");
	});

	it("closes a revision session on branch checkout while keeping it on publish", async () => {
		const r = router();
		fetchMock.mockResolvedValueOnce(ok(revisionResponse()));
		await enableLiveDiff(input(r, { scope: "commit-x", oldScope: undefined }));

		const branchListener = (BranchUpdaterService.addListener as jest.Mock).mock.calls[0]?.[0];
		expect(branchListener).toBeDefined();

		branchListener({}, OnBranchUpdateCaller.Publish);
		await flush();
		expect(useLiveDiffStore.getState().session?.status).toBe("on");

		branchListener({}, OnBranchUpdateCaller.Checkout);
		await flush();
		expect(useLiveDiffStore.getState().session).toBeNull();

		fetchMock.mockResolvedValueOnce(ok(revisionResponse()));
		await enableLiveDiff(input(r, { scope: "commit-x", oldScope: undefined }));
		expect(useLiveDiffStore.getState().session?.status).toBe("on");

		branchListener({}, OnBranchUpdateCaller.CheckoutToNewCreatedBranch);
		await flush();
		expect(useLiveDiffStore.getState().session).toBeNull();
	});
});

describe("liveDiff cache", () => {
	it("does not serve another workspace's old side", async () => {
		const r = router();
		setLiveDiffWorkspace("/ws/one");
		fetchMock.mockResolvedValueOnce(ok(response(FileStatus.modified)));
		await enableLiveDiff(input(r));
		disableLiveDiff(r as never);

		setLiveDiffWorkspace("/ws/two");
		fetchMock.mockResolvedValueOnce(ok(response(FileStatus.modified)));
		await enableLiveDiff(input(r));
		expect(fetchMock).toHaveBeenCalledTimes(2);
		disableLiveDiff(r as never);

		setLiveDiffWorkspace("/ws/two");
		await enableLiveDiff(input(r));
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it("keeps the recently used entries and forgets the oldest", async () => {
		const r = router();
		const open = async (name: string) => {
			await enableLiveDiff(input(r, { articlePath: `cat/${name}.md` }));
			disableLiveDiff(r as never);
		};
		fetchMock.mockResolvedValue(ok(response(FileStatus.modified)));
		for (let i = 0; i < 8; i++) await open(`a${i}`);
		await open("a0");
		expect(fetchMock).toHaveBeenCalledTimes(8);

		await open("a8");
		await open("a0");
		expect(fetchMock).toHaveBeenCalledTimes(9);
		await open("a1");
		expect(fetchMock).toHaveBeenCalledTimes(10);
	});
});

const revisionResponse = (extra: Record<string, unknown> = {}) => ({
	...response(FileStatus.modified),
	scope: { commit: "x" },
	oldScope: { commit: "p" },
	revision: { content: "# Ревизия", tree: { type: "doc" } },
	...extra,
});

describe("liveDiff revision session", () => {
	it("asks the server for the parent, keeps the resolved old scope and writes all three parameters on top of the address", async () => {
		const r = router();
		Object.assign(r.query, { mode: "markdown" });
		fetchMock.mockResolvedValueOnce(ok(revisionResponse()));
		await enableLiveDiff(input(r, { scope: "commit-x", oldScope: undefined, view: "markdown" }));

		expect(apiUrlCreator.getArticleDiffUrl).toHaveBeenCalledWith("commit-x", undefined);
		const session = useLiveDiffStore.getState().session;
		expect(session?.status).toBe("on");
		expect(session?.oldScope).toBe("commit-p");
		expect(session?.revision?.content).toBe("# Ревизия");
		expect(r.pushQuery).toHaveBeenCalledWith({
			mode: "markdown",
			diff: "1",
			oldScope: "commit-p",
			scope: "commit-x",
		});

		disableLiveDiff(r as never);
		expect(r.pushQuery).toHaveBeenLastCalledWith({
			mode: "markdown",
			diff: undefined,
			oldScope: undefined,
			scope: undefined,
		});
	});

	it("opens the first commit without a baseline: nothing to compare with, the revision is still shown", async () => {
		const r = router();
		fetchMock.mockResolvedValueOnce(ok(revisionResponse({ baseline: null, oldScope: { commit: "x" } })));
		await enableLiveDiff(input(r, { scope: "commit-x", oldScope: undefined }));
		const session = useLiveDiffStore.getState().session;
		expect(session?.status).toBe("on");
		expect(session?.baseline).toBeNull();
		expect(session?.revision?.tree).toEqual({ type: "doc" });
	});

	it("goes to markdown on the old path when the revision has no tree and the editor is wysiwyg", async () => {
		const r = router();
		fetchMock.mockResolvedValueOnce(ok(revisionResponse({ revision: { content: "x", tree: null } })));
		await enableLiveDiff(input(r, { scope: "commit-x", oldScope: undefined }));
		expect(useLiveDiffStore.getState().session).toBeNull();
		expect(r.pushQuery).toHaveBeenCalledWith({
			diff: "1",
			oldScope: "commit-p",
			scope: "commit-x",
			mode: "markdown",
		});
	});

	it("stays on for markdown when neither side has a tree", async () => {
		const r = router();
		fetchMock.mockResolvedValueOnce(
			ok(
				revisionResponse({
					baseline: { content: "old", tree: null },
					revision: { content: "x", tree: null },
				}),
			),
		);
		await enableLiveDiff(input(r, { scope: "commit-x", oldScope: undefined, view: "markdown" }));
		expect(useLiveDiffStore.getState().session?.status).toBe("on");
	});

	it("falls back to the old path when the article does not exist in the revision", async () => {
		const r = router();
		fetchMock.mockResolvedValueOnce(ok(revisionResponse({ revision: null })));
		await enableLiveDiff(input(r, { scope: "commit-x", oldScope: undefined }));
		expect(useLiveDiffStore.getState().session).toBeNull();
		expect(r.pushQuery).toHaveBeenCalledWith({ diff: "1", oldScope: "commit-p", scope: "commit-x" });
	});
});

describe("isLiveDiffPage", () => {
	const diff = (scope: unknown) => ({
		sideBarData: response(FileStatus.modified).sideBarData,
		scope,
		oldScope: "HEAD",
	});

	it("takes the live path for an edit page whose diff has no historical scope", () => {
		expect(isLiveDiffPage({ mode: "edit", diff: diff(null) as never })).toBe(true);
	});

	it.each([
		["a historical scope in the page data", { mode: "edit", diff: diff({ commit: "x" }) }],
		["markdown with a historical scope", { mode: "markdown", diff: diff({ commit: "x" }) }],
		["a read page", { mode: "read", diff: diff(null) }],
		["no diff at all", { mode: "edit", diff: undefined }],
	])("keeps the old path for %s", (_, data) => {
		expect(isLiveDiffPage(data as never)).toBe(false);
	});
});
