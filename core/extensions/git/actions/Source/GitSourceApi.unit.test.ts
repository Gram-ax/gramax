import NetworkApiError from "@ext/errorHandlers/network/NetworkApiError";
import type GitlabSourceAPI from "@ext/git/actions/Source/GitLab/logic/GitlabSourceAPI";
import type GitlabSourceData from "@ext/git/actions/Source/GitLab/logic/GitlabSourceData";
import sourcesAPI from "@ext/git/actions/Source/sourcesApi";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";

const sourceData = {
	sourceType: SourceType.gitLab,
	domain: "gitlab.example.com",
	protocol: "https",
	token: "expired-token",
	userName: "user",
	userEmail: "user@example.com",
} as GitlabSourceData;

const mockResponse = (status: number, body: unknown) => {
	const res = {
		ok: status >= 200 && status < 300,
		status,
		url: "https://gitlab.example.com/api/v4/user",
		headers: new Map<string, string>(),
		json: async () => body,
		text: async () => JSON.stringify(body),
		clone: () => res,
	};
	return res as unknown as Response;
};

describe("GitSourceApi.healthcheck", () => {
	const originalFetch = global.fetch;

	afterEach(() => {
		global.fetch = originalFetch;
	});

	test("returns true when the server responds with a user", async () => {
		global.fetch = jest.fn(async () =>
			mockResponse(200, { name: "User", email: "user@example.com", username: "user", avatar_url: "" }),
		) as unknown as typeof fetch;
		const api = sourcesAPI.GitLab(sourceData, "https://auth.example.com") as GitlabSourceAPI;

		await expect(api.healthcheck()).resolves.toBe(true);
	});

	test.each([401, 403])("returns true when the server responds with HTTP %i", async (status) => {
		global.fetch = jest.fn(async () =>
			mockResponse(status, { message: "401 Unauthorized" }),
		) as unknown as typeof fetch;
		const api = sourcesAPI.GitLab(sourceData, "https://auth.example.com") as GitlabSourceAPI;

		await expect(api.healthcheck()).resolves.toBe(true);
	});

	test("rejects when the server returns a 5xx error", async () => {
		global.fetch = jest.fn(async () =>
			mockResponse(503, { message: "Service Unavailable" }),
		) as unknown as typeof fetch;
		const api = sourcesAPI.GitLab(sourceData, "https://auth.example.com") as GitlabSourceAPI;

		await expect(api.healthcheck()).rejects.toBeInstanceOf(NetworkApiError);
	});

	test("rejects when the server is unreachable", async () => {
		global.fetch = jest.fn(async () => {
			throw new TypeError("Failed to fetch");
		}) as unknown as typeof fetch;
		const api = sourcesAPI.GitLab(sourceData, "https://auth.example.com") as GitlabSourceAPI;

		await expect(api.healthcheck()).rejects.toBeInstanceOf(NetworkApiError);
	});
});
