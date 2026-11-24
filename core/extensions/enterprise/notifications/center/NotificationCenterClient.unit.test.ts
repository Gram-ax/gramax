import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import Url from "@core-ui/ApiServices/Types/Url";
import NotificationCenterClient from "@ext/enterprise/notifications/center/NotificationCenterClient";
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

describe("NotificationCenterClient with GES down", () => {
	beforeEach(() => {
		(ErrorConfirmService.notify as jest.Mock).mockClear();
	});

	test.each([
		["summary", () => client.summary()],
		["history", () => client.history("unread")],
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
		["resolve", () => client.resolve("bank/tariffs", "index.md")],
	])("reports a failed %s: the user clicked it", async (_, act) => {
		await act();
		expect(ErrorConfirmService.notify).toHaveBeenCalledTimes(1);
	});
});
