import type { EnterpriseWorkspace } from "@ext/enterprise/EnterpriseWorkspace";
import MergeNotificationHandler from "@ext/enterprise/notifications/MergeNotificationHandler";
import { NotificationState } from "@ext/enterprise/notifications/types";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";
import type ParserContextFactory from "@ext/markdown/core/Parser/ParserContext/ParserContextFactory";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

jest.mock("@ext/enterprise/notifications/getResourceConfig", () => ({
	getResourceConfig: jest.fn().mockResolvedValue({ mainBranch: "master" }),
}));

describe("MergeNotificationHandler", () => {
	const fetchMock = jest.fn();
	const originalFetch = global.fetch;

	beforeEach(() => {
		fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({}) });
		global.fetch = fetchMock as unknown as typeof fetch;
	});

	afterAll(() => {
		global.fetch = originalFetch;
	});

	const article = {
		props: {
			title: "Article",
			notifications: { state: NotificationState.OnChange, groups: [], users: ["reader@test.com"] },
		},
		getContent: async () => "",
	};

	const catalog = {
		name: "catalog",
		props: { title: "Catalog A" },
		update: jest.fn(),
		getItemRefPath: jest.fn(),
		findItemByItemPath: () => article,
		getPathname: async () => "g/a/master/-/article",
		repo: {
			storage: { getStorageData: async () => ({ group: "g", name: "a" }) },
			gvc: {
				getHeadCommit: async () => "after",
				diff: async () => ({ files: [{ path: { value: "article.md" }, status: FileStatus.modified }] }),
			},
		},
	};

	const mergeInto = async (target: string) => {
		let onMerge: (event: unknown) => Promise<void>;
		const workspace = {
			events: { on: (_: string, handler: typeof onMerge) => (onMerge = handler) },
			getGesUrl: () => "https://ges",
		} as unknown as EnterpriseWorkspace;
		const parser = { parse: async () => ({ editTree: null }) } as unknown as MarkdownParser;
		const contextFactory = { fromArticle: async () => ({}) } as unknown as ParserContextFactory;

		new MergeNotificationHandler(workspace, parser, contextFactory).mount();
		await onMerge({
			catalog,
			targetBranch: target,
			sourceData: { token: "editor-token" },
			beforeMergeCommit: "before",
		});
	};

	test("sends the merged catalog's resourceId with the merger's token", async () => {
		await mergeInto("master");

		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0];
		expect(url).toBe("https://ges/enterprise/notifications/send");
		expect(init.headers.Authorization).toBe("Bearer editor-token");
		expect(JSON.parse(init.body)).toMatchObject({
			resourceId: "g/a",
			recipients: { users: ["reader@test.com"] },
			notification: { catalogName: "Catalog A", articlePath: "/g/a/master/-/article", filePath: "article.md" },
		});
	});
});
