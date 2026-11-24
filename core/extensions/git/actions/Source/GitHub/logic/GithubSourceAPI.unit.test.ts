import NetworkApiError from "@ext/errorHandlers/network/NetworkApiError";
import type GitHubSourceData from "@ext/git/actions/Source/GitHub/logic/GitHubSourceData";
import type GithubSourceAPI from "@ext/git/actions/Source/GitHub/logic/GithubSourceAPI";
import sourcesAPI from "@ext/git/actions/Source/sourcesApi";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";

const sourceData = {
	sourceType: SourceType.gitHub,
	domain: "github.com",
	token: "token",
	userName: "user",
	userEmail: "user@example.com",
} as GitHubSourceData;

const responseWithNoRequestsLeft = (status: number, body: unknown) => {
	const res = {
		ok: status >= 200 && status < 300,
		status,
		url: "https://api.github.com/repos/group/repo",
		headers: new Map([["x-ratelimit-remaining", "0"]]),
		json: async () => body,
		text: async () => JSON.stringify(body),
		clone: () => res,
	};
	return res as unknown as Response;
};

describe("GithubSourceAPI", () => {
	const originalFetch = global.fetch;

	afterEach(() => {
		global.fetch = originalFetch;
	});

	// gh#204: with no network, fetch rejects before any response. GitLab, Gitea and GitVerse turn that into
	// a NetworkApiError and report it through onError (the error modal); GitHub let the raw TypeError through,
	// so the user saw no error and the account and repository lists kept loading.
	test("reports a failed request through onError when there is no network", async () => {
		global.fetch = jest.fn(async () => {
			throw new TypeError("Failed to fetch");
		}) as unknown as typeof fetch;
		const onError = jest.fn();
		const api = sourcesAPI.GitHub(sourceData, "https://auth.example.com", onError) as GithubSourceAPI;

		await expect(api.getInstallations()).rejects.toBeInstanceOf(NetworkApiError);
		expect(onError).toHaveBeenCalledTimes(1);
		expect(onError.mock.calls[0][0]).toBeInstanceOf(NetworkApiError);
	});

	// GitHub sends `x-ratelimit-remaining: 0` with the response to the last request the limit allows: that
	// request succeeded, only the next one is refused (403 or 429). Treating the header alone as the refusal
	// threw away the data of a successful response and showed the user a limit error.
	test("returns the data of the last request the rate limit allows", async () => {
		global.fetch = jest.fn(async () => responseWithNoRequestsLeft(200, { id: 1 })) as unknown as typeof fetch;
		const onError = jest.fn();
		const api = sourcesAPI.GitHub(sourceData, "https://auth.example.com", onError) as GithubSourceAPI;

		await expect(api.isRepositoryExists({ group: "group", name: "repo" } as GitStorageData)).resolves.toBe(true);
		expect(onError).not.toHaveBeenCalled();
	});

	test("reports a request refused by the rate limit", async () => {
		global.fetch = jest.fn(async () =>
			responseWithNoRequestsLeft(403, { message: "API rate limit exceeded for user ID 1." }),
		) as unknown as typeof fetch;
		const onError = jest.fn();
		const api = sourcesAPI.GitHub(sourceData, "https://auth.example.com", onError) as GithubSourceAPI;

		await expect(api.isRepositoryExists({ group: "group", name: "repo" } as GitStorageData)).rejects.toThrow(
			"Github request limit has been exceeded",
		);
		expect(onError).toHaveBeenCalledTimes(1);
	});
});
