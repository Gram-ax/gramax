/**
 * @jest-environment node
 */
import getAvailableCatalogsServer from "@app/utils/getAvailableCatalogsServer";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import checkTitleAvailability from "./checkTitleAvailability";

jest.mock("@app/utils/getAvailableCatalogsServer", () => jest.fn());

const gitStorage = (group: string, name: string) => ({
	getType: async () => SourceType.gitLab,
	getGroup: async () => group,
	getName: async () => name,
});

const setUp = () => {
	jest.mocked(getAvailableCatalogsServer).mockReset();
	const catalogs = new Map([
		["guide", { name: "guide", props: { title: "Guide" }, repo: {} }],
		[
			"other",
			{
				name: "other",
				props: { title: "  Handbook " },
				repo: { storage: gitStorage("team/sub", "other") },
			},
		],
		["old-copy", { name: "old-copy", props: { title: "Guide" }, repo: {} }],
	]);
	Reflect.set(checkTitleAvailability, "_app", { wm: { current: () => ({ getAllCatalogs: () => catalogs }) } });
};

test("checks titles in the workspace while allowing a catalog to keep its existing title", async () => {
	setUp();
	const check = (title: string) => checkTitleAvailability.do({ ctx: null, catalogName: "guide", title });
	await expect(check("handbook")).resolves.toEqual({ available: false });
	await expect(check("  GUIDE ")).resolves.toEqual({ available: true });
	await expect(check("New title")).resolves.toEqual({ available: true });
});

test("checks titles through the server endpoint across the whole workspace and excludes only downloaded git repos", async () => {
	setUp();
	const checkTitle = jest.fn(async () => ({ taken: true }));
	const list = jest.fn();
	jest.mocked(getAvailableCatalogsServer).mockResolvedValue({
		server: { url: "https://ges.example", list, checkTitle, logo: jest.fn() },
		account: "server-check-account",
	});

	await expect(
		checkTitleAvailability.do({ ctx: null, catalogName: "guide", title: "  Секретный ", publishing: true }),
	).resolves.toEqual({ available: false });
	expect(checkTitle).toHaveBeenCalledWith("  Секретный ", ["team/sub/other"]);
	expect(list).not.toHaveBeenCalled();
});

test("reports unknown availability when the server title check fails without falling back to partial visible lists", async () => {
	setUp();
	const checkTitle = jest.fn().mockRejectedValue(new Error("503 Service Unavailable"));
	const list = jest.fn(async () => []);
	jest.mocked(getAvailableCatalogsServer).mockResolvedValue({
		server: { url: "https://ges.example", list, checkTitle, logo: jest.fn() },
		account: "server-check-error-account",
	});

	await expect(
		checkTitleAvailability.do({ ctx: null, catalogName: "guide", title: "Hidden", refresh: true }),
	).resolves.toEqual({ available: null });
	expect(list).not.toHaveBeenCalled();
});

describe("fallback for older GES without /catalogs/check-title", () => {
	const unsupported = () => jest.fn(async () => ({ supported: false as const }));

	test("checks titles of catalogs visible in GES without downloading them", async () => {
		setUp();
		const list = jest.fn(async () => [{ name: "docs", repo: "dr/docs", branch: "main", title: "Документы" }]);
		jest.mocked(getAvailableCatalogsServer).mockResolvedValue({
			server: { url: "https://ges.example", list, checkTitle: unsupported(), logo: jest.fn() },
			account: "title-check-account",
		});

		await expect(
			checkTitleAvailability.do({ ctx: null, catalogName: "guide", title: "  документы ", publishing: true }),
		).resolves.toEqual({ available: false });
		expect(list).toHaveBeenCalledTimes(1);
	});

	test("refreshes the GES list before saving so a recently taken title is detected", async () => {
		setUp();
		const list = jest
			.fn()
			.mockResolvedValueOnce([])
			.mockResolvedValueOnce([{ name: "docs", repo: "dr/docs", branch: "main", title: "Documents" }]);
		jest.mocked(getAvailableCatalogsServer).mockResolvedValue({
			server: { url: "https://ges.example", list, checkTitle: unsupported(), logo: jest.fn() },
			account: "title-save-account",
		});

		const check = (refresh?: boolean) =>
			checkTitleAvailability.do({ ctx: null, catalogName: "guide", title: "Documents", refresh });
		await expect(check()).resolves.toEqual({ available: true });
		await expect(check()).resolves.toEqual({ available: true });
		await expect(check(true)).resolves.toEqual({ available: false });
		expect(list).toHaveBeenCalledTimes(2);
	});

	test("reports unknown availability when GES fails before any list has been cached", async () => {
		setUp();
		const list = jest.fn().mockRejectedValue(new Error("GES unavailable"));
		jest.mocked(getAvailableCatalogsServer).mockResolvedValue({
			server: { url: "https://ges.example", list, checkTitle: unsupported(), logo: jest.fn() },
			account: "unavailable-title-check-account",
		});

		await expect(
			checkTitleAvailability.do({ ctx: null, catalogName: "guide", title: "Documents", refresh: true }),
		).resolves.toEqual({ available: null });
	});

	test("uses the cached GES list when refreshing it fails", async () => {
		setUp();
		const list = jest
			.fn()
			.mockResolvedValueOnce([{ name: "docs", repo: "dr/docs", branch: "main", title: "Documents" }])
			.mockRejectedValue(new Error("GES unavailable"));
		jest.mocked(getAvailableCatalogsServer).mockResolvedValue({
			server: { url: "https://ges.example", list, checkTitle: unsupported(), logo: jest.fn() },
			account: "cached-title-check-account",
		});

		const check = (title: string, refresh?: boolean) =>
			checkTitleAvailability.do({ ctx: null, catalogName: "guide", title, refresh });
		await expect(check("Documents")).resolves.toEqual({ available: false });
		await expect(check("Documents", true)).resolves.toEqual({ available: false });
		await expect(check("New title", true)).resolves.toEqual({ available: true });
	});
});
