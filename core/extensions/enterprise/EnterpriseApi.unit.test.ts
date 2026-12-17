/**
 * @jest-environment node
 */
import { GesError } from "@ext/enterprise/errors/GesError";
import EnterpriseApi from "./EnterpriseApi";
import { EnterpriseAuthResult } from "./types/EnterpriseAuthResult";

describe("EnterpriseApi.checkIsAdmin", () => {
	const api = new EnterpriseApi("https://ges.example");
	afterEach(() => jest.restoreAllMocks());

	test("checks access with the user token and permits a successful response", async () => {
		const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status: 200 }));

		await expect(api.checkIsAdmin("token")).resolves.toBe(EnterpriseAuthResult.Permitted);
		expect(fetchMock).toHaveBeenCalledWith("https://ges.example/enterprise/config/check", {
			headers: { Authorization: "Bearer token" },
			credentials: "include",
		});
	});

	test.each([401, 403])("reports an access denial for HTTP %i", async (status) => {
		jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status }));

		await expect(api.checkIsAdmin("token")).resolves.toBe(EnterpriseAuthResult.Forbidden);
	});

	test.each([404, 503])("reports a failed check for HTTP %i", async (status) => {
		jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status }));

		await expect(api.checkIsAdmin("token")).resolves.toBe(EnterpriseAuthResult.Error);
	});

	test("reports a failed check when GES cannot be reached", async () => {
		jest.spyOn(global, "fetch").mockRejectedValue(new TypeError("network down"));

		await expect(api.checkIsAdmin("token")).resolves.toBe(EnterpriseAuthResult.Error);
	});
});

describe("EnterpriseApi.saveWorkspaceLayout", () => {
	afterEach(() => jest.restoreAllMocks());

	test("posts only layout items and resource manifests to the authenticated GES workspace endpoint", async () => {
		const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status: 200 }));
		const items = [{ type: "catalog" as const, name: "guide" }];

		const widgetManifests = [{ id: "widget", markdown: "Text", resources: { "saved.png": "version:1" } }];
		await new EnterpriseApi("https://ges.example").saveWorkspaceLayout("token", items, widgetManifests);

		expect(fetchMock).toHaveBeenCalledWith("https://ges.example/enterprise/config/workspace/layout/set", {
			method: "POST",
			headers: { "Content-Type": "application/json", Authorization: "Bearer token" },
			body: JSON.stringify({ items, widgetManifests }),
			credentials: "include",
		});
	});

	test("posts a plain layout array when no manifests are supplied", async () => {
		const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status: 200 }));
		const items = [{ type: "catalog" as const, name: "renamed" }];
		await new EnterpriseApi("https://ges.example").saveWorkspaceLayout("token", items);

		expect(fetchMock).toHaveBeenCalledWith(
			"https://ges.example/enterprise/config/workspace/layout/set",
			expect.objectContaining({ body: JSON.stringify(items) }),
		);
	});

	test("rejects when GES does not save the layout", async () => {
		jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status: 500 }));

		await expect(new EnterpriseApi("https://ges.example").saveWorkspaceLayout("token", [], [])).rejects.toEqual(
			new GesError("unavailable"),
		);
	});
});

describe("EnterpriseApi.healthcheckAiAgent", () => {
	afterEach(() => jest.restoreAllMocks());

	test("reports the agent unavailable when GES says it is not enabled", async () => {
		jest.spyOn(global, "fetch").mockResolvedValue(
			new Response(JSON.stringify({ type: "not_enabled" }), { status: 503 }),
		);

		await expect(new EnterpriseApi("https://ges.example").healthcheckAiAgent("token")).resolves.toBe("unavailable");
	});

	test("reports a failed check when a proxy answers 503 instead of GES", async () => {
		jest.spyOn(global, "fetch").mockResolvedValue(
			new Response("<html>Service Unavailable</html>", { status: 503 }),
		);

		await expect(new EnterpriseApi("https://ges.example").healthcheckAiAgent("token")).resolves.toBe("failed");
	});

	test("reports a failed check when GES cannot reach the AI server", async () => {
		jest.spyOn(global, "fetch").mockResolvedValue(
			new Response(JSON.stringify({ type: "not_enabled" }), { status: 502 }),
		);

		await expect(new EnterpriseApi("https://ges.example").healthcheckAiAgent("token")).resolves.toBe("failed");
	});
});

describe("EnterpriseApi.checkShareNotificationsEnabled", () => {
	afterEach(() => jest.restoreAllMocks());

	test.each([
		[204, true],
		[503, false],
	] as const)("maps HTTP %i to %s", async (status, expected) => {
		const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status }));

		await expect(new EnterpriseApi("https://ges.example").checkShareNotificationsEnabled("token")).resolves.toBe(
			expected,
		);
		expect(fetchMock).toHaveBeenCalledWith("https://ges.example/enterprise/share/notifications/enabled", {
			headers: { Authorization: "Bearer token" },
		});
	});

	test("does not report the database disconnected when GES cannot be reached", async () => {
		jest.spyOn(global, "fetch").mockRejectedValue(new TypeError("network down"));

		await expect(
			new EnterpriseApi("https://ges.example").checkShareNotificationsEnabled("token"),
		).resolves.toBeNull();
	});
});

describe("EnterpriseApi.getAvailableCatalogs", () => {
	afterEach(() => jest.restoreAllMocks());

	test("returns the catalogs GES lists", async () => {
		const catalogs = [{ name: "guide", repo: "docs/guide", branch: "main" }];
		jest.spyOn(global, "fetch").mockResolvedValue(
			new Response(JSON.stringify({ updatedAt: "now", catalogs }), { status: 200 }),
		);

		await expect(new EnterpriseApi("https://ges.example").getAvailableCatalogs("token")).resolves.toEqual(catalogs);
	});

	test("rejects instead of returning an empty list when GES fails", async () => {
		jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status: 503 }));

		await expect(new EnterpriseApi("https://ges.example").getAvailableCatalogs("token")).rejects.toEqual(
			new GesError("unavailable"),
		);
	});

	test("rejects as offline when the request fails", async () => {
		jest.spyOn(global, "fetch").mockRejectedValue(new TypeError("network down"));

		await expect(new EnterpriseApi("https://ges.example").getAvailableCatalogs("token")).rejects.toEqual(
			new GesError("offline"),
		);
	});
});

describe("EnterpriseApi schedule", () => {
	afterEach(() => jest.restoreAllMocks());

	test("sends the client's head only when it has one", async () => {
		const fetchMock = jest
			.spyOn(global, "fetch")
			.mockImplementation(async () => new Response(JSON.stringify({ schedule: null }), { status: 200 }));
		const api = new EnterpriseApi("https://ges.example");

		await api.getSchedule("token", "bank/cards", "tarify-2027", "abc");
		await api.getSchedule("token", "bank/cards", "tarify-2027");

		expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
			"https://ges.example/enterprise/schedule/get?resourceId=bank%2Fcards&sourceBranch=tarify-2027&head=abc",
			"https://ges.example/enterprise/schedule/get?resourceId=bank%2Fcards&sourceBranch=tarify-2027",
		]);
	});

	test("reads a server without the route or without an answer as one that does not schedule", async () => {
		const api = new EnterpriseApi("https://ges.example");
		jest.spyOn(global, "fetch").mockResolvedValueOnce(new Response("", { status: 404 }));
		expect(await api.getSchedule("token", "bank/cards", "tarify-2027")).toBeNull();
		jest.spyOn(global, "fetch").mockRejectedValueOnce(new TypeError("network down"));
		expect(await api.getSchedule("token", "bank/cards", "tarify-2027")).toBeNull();
	});

	test("tells a server without the route apart from one that failed", async () => {
		const api = new EnterpriseApi("https://ges.example");
		const branch = { resourceId: "bank/cards", sourceBranch: "tarify-2027" };

		jest.spyOn(global, "fetch").mockResolvedValueOnce(new Response(null, { status: 404 }));
		expect(await api.cancelSchedule("token", branch)).toEqual({ error: "no-route" });

		jest.spyOn(global, "fetch").mockResolvedValueOnce(new Response("oops", { status: 502 }));
		expect(await api.cancelSchedule("token", branch)).toEqual({ error: "unavailable" });

		jest.spyOn(global, "fetch").mockRejectedValueOnce(new TypeError("offline"));
		expect(await api.cancelSchedule("token", branch)).toEqual({ error: "unavailable" });

		jest.spyOn(global, "fetch").mockResolvedValueOnce(new Response(null, { status: 204 }));
		expect(await api.cancelSchedule("token", branch)).toEqual({});
	});
});

describe("EnterpriseApi.getCatalogRepositoryName", () => {
	afterEach(() => jest.restoreAllMocks());

	const body = { catalogTitle: "Guide", localCatalogRepositoryNames: ["notes"] };

	test("posts the request with the user token", async () => {
		const answer = { group: "docs/team", repositoryName: "guide", isRepositoryNameAlreadyExists: false };
		const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(new Response(JSON.stringify(answer)));

		await expect(new EnterpriseApi("https://ges.example").getCatalogRepositoryName("token", body)).resolves.toEqual(
			answer,
		);
		expect(fetchMock).toHaveBeenCalledWith("https://ges.example/enterprise/catalogs/repository-name", {
			method: "POST",
			headers: { "Content-Type": "application/json", Authorization: "Bearer token" },
			body: JSON.stringify(body),
			credentials: "include",
		});
	});

	test("reads 404 of an older GES as not supported", async () => {
		jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status: 404 }));

		await expect(new EnterpriseApi("https://ges.example").getCatalogRepositoryName("token", body)).resolves.toEqual(
			{
				supported: false,
			},
		);
	});

	test("rejects on any other failure", async () => {
		jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status: 500 }));

		await expect(new EnterpriseApi("https://ges.example").getCatalogRepositoryName("token", body)).rejects.toEqual(
			new GesError("unavailable"),
		);
	});
});

describe("EnterpriseApi.checkCatalogTitle", () => {
	const body = { title: "Guide", excludeRepos: ["docs/team/mine"] };

	afterEach(() => jest.restoreAllMocks());

	test("posts to /enterprise/catalogs/check-title and returns the taken flag", async () => {
		const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(new Response(JSON.stringify({ taken: true })));

		await expect(new EnterpriseApi("https://ges.example").checkCatalogTitle("token", body)).resolves.toEqual({
			taken: true,
		});
		expect(fetchMock).toHaveBeenCalledWith(
			"https://ges.example/enterprise/catalogs/check-title",
			expect.objectContaining({
				method: "POST",
				headers: { "Content-Type": "application/json", Authorization: "Bearer token" },
				body: JSON.stringify(body),
				credentials: "include",
			}),
		);
	});

	test("reads 404 of an older GES as not supported", async () => {
		jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status: 404 }));

		await expect(new EnterpriseApi("https://ges.example").checkCatalogTitle("token", body)).resolves.toEqual({
			supported: false,
		});
	});

	test("rejects on 503 when GES cache is unavailable", async () => {
		jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status: 503 }));

		await expect(new EnterpriseApi("https://ges.example").checkCatalogTitle("token", body)).rejects.toEqual(
			new GesError("unavailable"),
		);
	});

	test.each([undefined, {}, { taken: "yes" }])("rejects malformed 200 payload: %j", async (payload) => {
		jest.spyOn(global, "fetch").mockResolvedValue(
			new Response(payload === undefined ? "not-json" : JSON.stringify(payload), { status: 200 }),
		);

		await expect(new EnterpriseApi("https://ges.example").checkCatalogTitle("token", body)).rejects.toEqual(
			new GesError("malformed"),
		);
	});
});
