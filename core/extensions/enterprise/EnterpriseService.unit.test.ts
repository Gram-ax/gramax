import type {
	ResourcesSettings,
	ResourceWithCatalog,
} from "@ext/enterprise/components/admin/settings/resources/types/ResourcesComponent";
import EnterpriseService from "./EnterpriseService";

describe("EnterpriseService saved GitLab group", () => {
	const originalFetch = global.fetch;
	afterEach(() => {
		global.fetch = originalFetch;
	});

	it.each([{ id: 7, fullPath: "docs/renamed" }, null])(
		"loads the saved group independently of workspace settings: %j",
		async (group) => {
			const controller = new AbortController();
			const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ group }) });
			global.fetch = fetchMock as never;
			await expect(
				new EnterpriseService("https://ges.test").getGitGroup("token", 7, controller.signal),
			).resolves.toEqual(group);
			expect(fetchMock).toHaveBeenCalledWith(
				"https://ges.test/enterprise/git/get-group?id=7",
				expect.objectContaining({
					headers: expect.objectContaining({ Authorization: "Bearer token" }),
					signal: controller.signal,
				}),
			);
		},
	);
});

describe("Metrics export cancellation", () => {
	const originalFetch = global.fetch;
	afterEach(() => {
		global.fetch = originalFetch;
	});
	test.each(["exportViewHistory", "exportSearchStatistics"] as const)("passes cancellation to %s", async (method) => {
		const controller = new AbortController();
		let requestSignal: AbortSignal;
		global.fetch = jest.fn(async (_url, init: RequestInit) => {
			requestSignal = init.signal;
			return { ok: true, status: 200, blob: async () => new Blob(["export"]) };
		}) as never;
		await new EnterpriseService("https://ges.example.com")[method](
			"token",
			{
				format: "csv",
				startDate: "2026-10-01",
				endDate: "2026-10-02",
				locale: "en",
				catalogs: [],
				userEmails: [],
				anonymousFilter: "all",
			},
			controller.signal,
		);
		expect(requestSignal).toBe(controller.signal);
	});
	test.each(["exportViewHistory", "exportSearchStatistics"] as const)(
		"preserves the request contract for %s",
		async (method) => {
			let request: { url: string; init: RequestInit };
			const blob = new Blob(["export"]);
			global.fetch = jest.fn(async (url, init: RequestInit) => {
				request = { url: String(url), init };
				return { ok: true, status: 200, blob: async () => blob };
			}) as never;
			const result = await new EnterpriseService("https://ges.example.com")[method]("token", {
				format: "xlsx",
				startDate: "2026-10-01",
				endDate: "2026-10-02",
				locale: "ru",
				catalogs: ["Catalog, one", "Catalog two"],
				userEmails: ["a,b@example.test"],
				anonymousFilter: "registered",
			});
			expect(result).toBe(blob);
			expect(request.url).toBe(`https://ges.example.com/enterprise/modules/metrics/${method}`);
			expect(request.init).toMatchObject({
				method: "POST",
				credentials: "include",
				headers: { Authorization: "Bearer token", "Content-Type": "application/json" },
			});
			expect(JSON.parse(request.init.body as string)).toEqual({
				format: "xlsx",
				startDate: "2026-10-01",
				endDate: "2026-10-02",
				locale: "ru",
				catalog: ["Catalog, one", "Catalog two"],
				userEmail: ["a,b@example.test"],
				...(method === "exportViewHistory" ? { anonymousFilter: "registered" } : {}),
			});
		},
	);
	test("does not retry an aborted export request", async () => {
		const controller = new AbortController();
		let requests = 0;
		global.fetch = jest.fn(async () => {
			requests++;
			controller.abort();
			throw controller.signal.reason;
		}) as never;
		await expect(
			new EnterpriseService("https://ges.example.com").exportSearchStatistics(
				"token",
				{
					format: "csv",
					startDate: "2026-10-01",
					endDate: "2026-10-02",
					locale: "en",
					catalogs: [],
				},
				controller.signal,
			),
		).rejects.toBe(controller.signal.reason);
		expect(requests).toBe(1);
	});
	test("sends the quiz table filters and cancellation to the quiz results export", async () => {
		const controller = new AbortController();
		let request: { url: string; init: RequestInit };
		const blob = new Blob(["export"]);
		global.fetch = jest.fn(async (url, init: RequestInit) => {
			request = { url: String(url), init };
			return { ok: true, status: 200, blob: async () => blob };
		}) as never;
		const result = await new EnterpriseService("https://ges.example.com").exportQuizResults(
			"token",
			{
				format: "xlsx",
				locale: "ru",
				filters: { users: ["alice@example.test"], tests: ["Safety"], result: ["failed"] },
			},
			controller.signal,
		);
		expect(result).toBe(blob);
		expect(request.url).toBe("https://ges.example.com/enterprise/modules/quiz/answer/export");
		expect(request.init.signal).toBe(controller.signal);
		expect(request.init).toMatchObject({
			method: "POST",
			headers: { Authorization: "Bearer token", "Content-Type": "application/json" },
		});
		expect(JSON.parse(request.init.body as string)).toEqual({
			format: "xlsx",
			locale: "ru",
			users: ["alice@example.test"],
			tests: ["Safety"],
			result: ["failed"],
		});
	});
});

describe("EnterpriseService saves", () => {
	const originalFetch = global.fetch;
	afterEach(() => {
		global.fetch = originalFetch;
	});

	it("does not retry a save the settings storage refused", async () => {
		const refusal = {
			ok: false,
			status: 503,
			json: async () => ({ reason: "ConfigStorageUnavailable" }),
		};
		const fetch = jest.fn(async () => refusal);
		global.fetch = fetch as never;

		await expect(
			new EnterpriseService("https://ges.example.com").setGuests("token", {} as never),
		).rejects.toMatchObject({ code: "config-storage-unavailable" });
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it("does not retry a save a proxy timed out on, as GES may have applied it", async () => {
		const fetch = jest.fn(async () => ({ ok: false, status: 504, json: async () => ({}) }));
		global.fetch = fetch as never;

		await expect(
			new EnterpriseService("https://ges.example.com").setGuests("token", {} as never),
		).rejects.toMatchObject({ code: "unavailable" });
		expect(fetch).toHaveBeenCalledTimes(1);
	});
});

describe("EnterpriseService license info", () => {
	it("requests license information from license/get with the user token", async () => {
		const response = {
			isValid: true,
			editorCount: 25,
			expirationDate: "2027-08-31T00:00:00.000Z",
			unlimitedEditors: false,
			occupiedEditors: 2,
		};
		const fetchMock = jest.fn().mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: async () => response,
		});
		global.fetch = fetchMock as never;

		const result = await new EnterpriseService("https://ges.example.com").getLicenseInfo("token");

		const [url, init] = fetchMock.mock.calls[0];
		expect(url).toBe("https://ges.example.com/enterprise/config/license/get");
		expect(init.headers).toMatchObject({ Authorization: "Bearer token" });
		expect(result).toEqual(response);
	});
});

describe("EnterpriseService resources", () => {
	it("posts the access save to access/set without the cached catalog metadata", async () => {
		const fetchMock = jest.fn().mockResolvedValueOnce({ ok: true, status: 200 });
		global.fetch = fetchMock as never;
		const config: ResourcesSettings = {
			id: "dr/gramax",
			mainBranch: "master",
			mainBranchProtected: true,
			access: { users: [], groups: [] },
		};
		const resource: ResourceWithCatalog = {
			...config,
			catalog: { name: "gramax", repo: "dr/gramax", branch: "master", title: "Gramax Docs", logo: "logo.svg" },
		};

		const groups = { upserts: [], renames: [], deletes: ["old"], archives: [] };

		await new EnterpriseService("https://ges.example.com").saveAccess("token", {
			resources: { upserts: [resource], deletes: ["dr/old"] },
			groups,
			users: { deletes: ["gone@example.com"] },
		});

		const [url, init] = fetchMock.mock.calls[0];
		expect(url).toBe("https://ges.example.com/enterprise/config/access/set");
		expect(JSON.parse(init.body)).toEqual({
			resources: { upserts: [config], deletes: ["dr/old"] },
			groups,
			users: { deletes: ["gone@example.com"] },
		});
	});
});
