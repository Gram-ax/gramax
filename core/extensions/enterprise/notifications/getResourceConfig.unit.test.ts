import { getResourceConfig } from "@ext/enterprise/notifications/getResourceConfig";

describe("getResourceConfig", () => {
	const originalFetch = global.fetch;
	const fetchMock = jest.fn();

	beforeEach(() => {
		fetchMock.mockReset();
		global.fetch = fetchMock as unknown as typeof fetch;
	});

	afterAll(() => {
		global.fetch = originalFetch;
	});

	test("sends the user's token to GES", async () => {
		fetchMock.mockResolvedValue({ ok: true, json: async () => ({ id: "g/a", mainBranch: "master" }) });

		const config = await getResourceConfig("https://ges", "g/a", "token");

		expect(config).toEqual({ id: "g/a", mainBranch: "master" });
		expect(fetchMock).toHaveBeenCalledWith("https://ges/enterprise/config/resources/getOne?resourceId=g%2Fa", {
			headers: { Authorization: "Bearer token" },
		});
	});

	test("passes the abort signal to fetch", async () => {
		const { signal } = new AbortController();
		fetchMock.mockResolvedValue({ ok: true, json: async () => ({ id: "g/a" }) });

		await getResourceConfig("https://ges", "g/a", "token", signal);

		expect(fetchMock).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ signal }));
	});

	test("does not call GES without a token", async () => {
		expect(await getResourceConfig("https://ges", "g/a", undefined)).toBeNull();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	test.each([401, 403])("returns null on %i without clearing user cookies", async (status) => {
		const setCookie = jest.spyOn(document, "cookie", "set");
		try {
			fetchMock.mockResolvedValue({ ok: false, status });
			expect(await getResourceConfig("https://ges", "g/a", "token")).toBeNull();
			expect(setCookie).not.toHaveBeenCalled();
		} finally {
			setCookie.mockRestore();
		}
	});
});
