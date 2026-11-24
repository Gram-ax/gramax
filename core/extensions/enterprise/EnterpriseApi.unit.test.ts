/**
 * @jest-environment node
 */
import EnterpriseApi from "./EnterpriseApi";

describe("EnterpriseApi.saveWorkspaceLayout", () => {
	afterEach(() => jest.restoreAllMocks());

	test("posts layout items to the authenticated GES workspace endpoint", async () => {
		const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status: 200 }));
		const items = [{ type: "catalog" as const, name: "guide" }];

		await new EnterpriseApi("https://ges.example").saveWorkspaceLayout("token", items);

		expect(fetchMock).toHaveBeenCalledWith("https://ges.example/enterprise/config/workspace/layout/set", {
			method: "POST",
			headers: { "Content-Type": "application/json", Authorization: "Bearer token" },
			body: JSON.stringify(items),
			credentials: "include",
		});
	});

	test("rejects when GES does not save the layout", async () => {
		jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status: 500 }));

		await expect(new EnterpriseApi("https://ges.example").saveWorkspaceLayout("token", [])).rejects.toThrow(
			"Failed to save workspace layout: 500",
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

		await expect(new EnterpriseApi("https://ges.example").getAvailableCatalogs("token")).rejects.toThrow(
			"Failed to get available catalogs: 503",
		);
	});

	test("rejects when the request fails", async () => {
		jest.spyOn(global, "fetch").mockRejectedValue(new TypeError("network down"));

		await expect(new EnterpriseApi("https://ges.example").getAvailableCatalogs("token")).rejects.toThrow(
			"network down",
		);
	});
});
