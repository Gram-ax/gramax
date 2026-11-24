import validateConfluenceServerSource from "@ext/import/logic/validateConfluenceServerSource";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";

const mockHttpFetch = jest.fn();

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest uses this flag for ES module mocks.
	__esModule: true,
	default: (name: string) => (name === "httpFetch" ? mockHttpFetch : undefined),
}));

const response = (status: number, body: unknown) => ({
	status,
	body: {},
	headers: { get: () => "application/json" },
	text: async () => JSON.stringify(body),
});

const user = { displayName: "User", username: "user", profilePicture: { path: "/images/user.png" } };
const input = { url: "https://example.com/confluence", token: "token" };

describe("validateConfluenceServerSource", () => {
	beforeEach(() => mockHttpFetch.mockReset());

	test.each([
		["https://example.com", "https://example.com"],
		[" example.com/confluence/ ", "https://example.com/confluence"],
		["https://example.com/wiki/confluence/?unused=1#top", "https://example.com/wiki/confluence"],
		["http://example.com:8090/confluence/", "http://example.com:8090/confluence"],
	])("checks and saves the complete server address %s", async (url, domain) => {
		mockHttpFetch.mockResolvedValueOnce(response(200, user));

		await expect(validateConfluenceServerSource({ ...input, url })).resolves.toEqual({
			domain,
			token: "token",
			sourceType: SourceType.confluenceServer,
			userName: "User",
			userEmail: "",
		});
		expect(mockHttpFetch).toHaveBeenCalledWith(`${domain}/rest/api/user/current`, {
			headers: { Authorization: "Bearer token" },
		});
	});

	test.each([
		[401, "token", "unauthorized"],
		[403, "token", "forbidden"],
		[404, "url", "not-found"],
		[408, "url", "http-timeout"],
		[429, "url", "rate-limit"],
		[500, "url", "server"],
		[502, "url", "server"],
		[503, "url", "server"],
		[504, "url", "http-timeout"],
		[400, "url", "http"],
		[302, "url", "http"],
		[204, "url", "http"],
	])("explains HTTP %s on the relevant form field", async (status, field, key) => {
		mockHttpFetch.mockResolvedValueOnce(response(status, { message: "Private server details" }));

		await expect(validateConfluenceServerSource(input)).rejects.toMatchObject({
			status,
			field,
			props: { messageTemplate: { key: `confluence.connection.${key}`, values: { status } } },
		});
	});

	test.each([null, {}, { type: "anonymous" }])("rejects an HTTP 200 response without a user: %j", async (body) => {
		mockHttpFetch.mockResolvedValueOnce(response(200, body));

		await expect(validateConfluenceServerSource(input)).rejects.toMatchObject({
			status: 200,
			field: "url",
			props: { messageTemplate: { key: "confluence.connection.invalid-response" } },
		});
	});

	test("explains an HTML login page with HTTP 200 instead of blaming the token", async () => {
		mockHttpFetch.mockResolvedValueOnce({
			...response(200, null),
			headers: { get: () => "text/html" },
			text: async () => "<html>Sign in</html>",
		});

		await expect(validateConfluenceServerSource(input)).rejects.toMatchObject({
			status: 200,
			field: "url",
			props: { messageTemplate: { key: "confluence.connection.invalid-response" } },
		});
	});

	test.each(["error sending request: invalid peer certificate", new TypeError("Failed to fetch")])(
		"distinguishes a transport failure from an HTTP 500: %s",
		async (cause) => {
			mockHttpFetch.mockRejectedValueOnce(cause);

			await expect(validateConfluenceServerSource(input)).rejects.toMatchObject({
				status: 0,
				field: "url",
				props: { messageTemplate: { key: "confluence.connection.network" } },
			});
		},
	);

	test.each([
		new DOMException("Timed out", "TimeoutError"),
		"Request canceled",
		"Request cancelled",
		new Error("Request cancelled"),
	])("explains a connection timeout separately: %s", async (cause) => {
		mockHttpFetch.mockRejectedValueOnce(cause);

		await expect(validateConfluenceServerSource(input)).rejects.toMatchObject({
			status: 0,
			props: { messageTemplate: { key: "confluence.connection.timeout" } },
		});
	});

	test("lets an unexpected error reach the generic error handler", async () => {
		const error = new Error("Unexpected invariant failure");
		mockHttpFetch.mockRejectedValueOnce(error);

		await expect(validateConfluenceServerSource(input)).rejects.toBe(error);
	});

	test("reports an invalid URL before sending a request", async () => {
		await expect(validateConfluenceServerSource({ ...input, url: "https://" })).rejects.toMatchObject({
			field: "url",
			props: { messageTemplate: { key: "confluence.connection.invalid-url" } },
		});
		expect(mockHttpFetch).not.toHaveBeenCalled();
	});
});
