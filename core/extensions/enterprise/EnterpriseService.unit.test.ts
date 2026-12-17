import type {
	ResourcesSettings,
	ResourceWithCatalog,
} from "@ext/enterprise/components/admin/settings/resources/types/ResourcesComponent";
import EnterpriseService from "./EnterpriseService";

describe("EnterpriseService user connector status", () => {
	const originalFetch = global.fetch;
	const service = new EnterpriseService("https://ges.example.com");

	afterEach(() => {
		global.fetch = originalFetch;
	});

	it.each([
		{ status: 200, body: { type: "db" }, connector: "registry" },
		{ status: 200, body: null, connector: "directory" },
		{ status: 404, body: { enabled: false }, connector: "none" },
		{ status: 404, body: null, connector: null },
		{ status: 403, body: { enabled: false }, connector: null },
		{ status: 503, body: { type: "db" }, connector: null },
	])("reads HTTP $status with body $body as $connector", async ({ status, body, connector }) => {
		global.fetch = jest.fn().mockResolvedValue({
			ok: status === 200,
			status,
			json: body ? jest.fn().mockResolvedValue(body) : jest.fn().mockRejectedValue(new SyntaxError()),
		}) as never;

		await expect(service.checkConnector()).resolves.toBe(connector);
	});

	it("leaves the status unknown after a network error", async () => {
		global.fetch = jest.fn().mockRejectedValue(new TypeError("Connection lost")) as never;

		await expect(service.checkConnector()).resolves.toBeNull();
	});

	it("leaves the status unknown without a server URL", async () => {
		await expect(new EnterpriseService("").checkConnector()).resolves.toBeNull();
	});
});

describe("EnterpriseService component status cancellation", () => {
	const originalFetch = global.fetch;
	afterEach(() => {
		global.fetch = originalFetch;
	});

	it("passes the status request signal through to fetch and does not retry an aborted request", async () => {
		const controller = new AbortController();
		const fetch = jest.fn(async (_url, init: RequestInit) => {
			expect(init.signal).toBe(controller.signal);
			controller.abort();
			throw controller.signal.reason;
		});
		global.fetch = fetch as never;
		await expect(
			new EnterpriseService("https://ges.example.com").getSystemStatus("token", controller.signal),
		).rejects.toBe(controller.signal.reason);
		expect(fetch).toHaveBeenCalledTimes(1);
	});
});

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

	it("marks an automatic network retry of a GES invitation with the original command identity", async () => {
		const fetch = jest
			.fn()
			.mockRejectedValueOnce(new TypeError("Connection lost"))
			.mockResolvedValueOnce({
				ok: true,
				status: 200,
				headers: { get: () => null },
			});
		global.fetch = fetch as never;
		const shareNotification = { eventId: "eec77ebb-e22d-4d33-9887-e32876472eb0", recipients: ["anna@example.com"] };
		await new EnterpriseService("https://ges.example.com").saveAccess("token", {
			resources: { upserts: [], deletes: [] },
			groups: { upserts: [], renames: [], deletes: [], archives: [] },
			users: { deletes: [] },
			shareNotification,
		});
		const bodies = fetch.mock.calls.map(([, init]) => JSON.parse(init.body));
		expect(bodies).toHaveLength(2);
		expect(bodies[0].shareNotification).toEqual(shareNotification);
		expect(bodies[1]).toEqual({ ...bodies[0], shareNotification: { ...shareNotification, retry: true } });
	});

	it("times out an applied SMTP save without retrying and reads the settings actually stored", async () => {
		jest.useFakeTimers();
		const mail = {
			sender: "sender@example.com",
			smtp: { host: "smtp.example.com", port: 587, user: "", password: "" },
		};
		let stored: unknown;
		const fetch = jest.fn((_url, init: RequestInit) => {
			stored = JSON.parse(init.body as string);
			return new Promise((_, reject) => {
				init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true });
			});
		});
		global.fetch = fetch as never;
		try {
			const service = new EnterpriseService("https://ges.example.com");
			const saving = expect(service.setMail("token", mail)).rejects.toMatchObject({
				code: "save-outcome-unknown",
			});
			await jest.advanceTimersByTimeAsync(10_000);
			await saving;
			expect(stored).toEqual(mail);
			expect(fetch).toHaveBeenCalledTimes(1);
			global.fetch = jest.fn(async () => ({
				ok: true,
				status: 200,
				headers: { get: () => null },
				json: async () => stored,
			})) as never;
			await expect(service.getConfig("mail", "token")).resolves.toMatchObject({ data: mail });
		} finally {
			jest.useRealTimers();
		}
	});

	it("does not automatically repeat an SMTP save after losing the response", async () => {
		const fetch = jest.fn(async () => {
			throw new TypeError("Failed to fetch");
		});
		global.fetch = fetch as never;
		await expect(
			new EnterpriseService("https://ges.example.com").setMail("token", {
				sender: "sender@example.com",
				smtp: { host: "smtp.example.com", port: 587, user: "", password: "" },
			}),
		).rejects.toMatchObject({ code: "save-outcome-unknown" });
		expect(fetch).toHaveBeenCalledTimes(1);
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
			accessRevision: "revision-from-getOne",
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

describe("EnterpriseService feedback reports", () => {
	test.each([
		[401, "not an administrator"],
		[403, "not an administrator"],
		[501, "the module is off"],
	])("throws instead of an empty report when GES answers %s (%s)", async (status) => {
		global.fetch = jest.fn().mockResolvedValue({ ok: false, status, json: async () => ({}) }) as never;
		const none = { catalog: [], article: [], author: [], search: "", order: "desc" as const, from: "", to: "" };

		await expect(
			new EnterpriseService("https://ges.example.com").getFeedbackComments("token", none),
		).rejects.toBeTruthy();
	});

	test("posts the processed mark and the export with the filters of the report", async () => {
		const fetch = jest
			.fn()
			.mockResolvedValue({ ok: true, status: 200, json: async () => ({}), blob: async () => new Blob(["x"]) });
		global.fetch = fetch as never;
		const service = new EnterpriseService("https://ges.example.com");

		await service.setFeedbackProcessed("token", { kind: "comments", ids: ["7"], processed: false });
		await service.exportFeedbackReport("token", "ratings", {
			catalog: ["docs"],
			article: [],
			author: [],
			search: "",
			status: "unprocessed",
			order: "desc",
			from: "a",
			to: "b",
			format: "xlsx",
			locale: "ru",
		});

		const [[seenUrl, seenInit], [exportUrl, exportInit]] = fetch.mock.calls;
		expect(seenUrl).toBe("https://ges.example.com/enterprise/modules/feedback/reports/processed/set");
		expect(JSON.parse(seenInit.body)).toEqual({ kind: "comments", ids: ["7"], processed: false });
		expect(exportUrl).toBe("https://ges.example.com/enterprise/modules/feedback/reports/ratings/export");
		expect(JSON.parse(exportInit.body)).toMatchObject({ catalog: ["docs"], status: "unprocessed", format: "xlsx" });
	});
});
