import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import Url from "@core-ui/ApiServices/Types/Url";
import NotificationCenterClient from "@ext/enterprise/notifications/center/logic/NotificationCenterClient";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => async () => ({ ok: false, status: 500, json: async () => ({ message: "GES is down" }) }),
}));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { notify: jest.fn() },
}));

const url = Url.fromBasePath("/api/enterprise/notifications/any", "");
const api = new Proxy({}, { get: () => () => url }) as ApiUrlCreator;
const client = new NotificationCenterClient(api);

test("a grouped broadcast opens the first article in its commit and a legacy broadcast opens its article in the delivery branch", async () => {
	const resolveNotification = jest.fn(() => url);
	const center = new NotificationCenterClient({ resolveNotification } as unknown as ApiUrlCreator);
	const item = {
		type: "broadcast",
		resourceId: "bank/tariffs",
		path: "first.md",
		branch: "release/docs",
		objectsCount: 3,
	};
	const commit = "a".repeat(40);
	await center.resolve({ ...item, publishedCommit: commit });
	await center.resolve(item);
	expect(resolveNotification.mock.calls).toEqual([
		[item.resourceId, item.path, item.branch, commit, undefined],
		[item.resourceId, item.path, item.branch, undefined, undefined],
	]);
});

test("a grouped catalog publication resolves the catalog with no article path", async () => {
	const resolveNotification = jest.fn(() => url);
	const center = new NotificationCenterClient({ resolveNotification } as unknown as ApiUrlCreator);
	await center.resolve({ resourceId: "bank/tariffs", type: "article.changed", scope: "catalog" });
	expect(resolveNotification).toHaveBeenCalledWith("bank/tariffs", undefined, undefined, undefined, "catalog");
});

describe("NotificationCenterClient with GES down", () => {
	beforeEach(() => {
		(ErrorConfirmService.notify as jest.Mock).mockClear();
	});

	test.each([
		["summary", () => client.summary()],
		["history", () => client.history("unread")],
		["visibility of the current cards", () => client.visibleIds([1, 2])],
		["filterOptions", () => client.filterOptions()],
	])("loads %s quietly: the panel shows its own error", async (_, load) => {
		expect(await load()).toBeNull();
		expect(ErrorConfirmService.notify).not.toHaveBeenCalled();
	});

	test("reads an opened article quietly: the user did not ask for it", async () => {
		expect(await client.readArticle("editor", "index.md")).toBe(false);
		expect(ErrorConfirmService.notify).not.toHaveBeenCalled();
	});

	test.each([
		["markRead", () => client.markRead([1], true)],
		["markAllRead", () => client.markAllRead()],
		[
			"resolve",
			() =>
				client.resolve({
					type: "article.changed",
					resourceId: "bank/tariffs",
					path: "index.md",
				}),
		],
	])("reports a failed %s: the user clicked it", async (_, act) => {
		await act();
		expect(ErrorConfirmService.notify).toHaveBeenCalledTimes(1);
	});
});
