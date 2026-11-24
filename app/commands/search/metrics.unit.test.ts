/** @jest-environment node */
import EnterpriseUser from "@ext/enterprise/EnterpriseUser";
import searchMetrics from "./metrics";

const GES = "https://ges.example.com";

const useApp = (sourceDatas: object[]) => {
	Reflect.set(searchMetrics, "_app", {
		wm: { current: () => ({ config: async () => ({ enterprise: { gesUrl: GES } }), path: () => "ws" }) },
		rp: { getSourceDatas: () => sourceDatas },
	});
};

const user = (isLogged: boolean, mail = "anna@example.com") => ({
	ctx: { user: { isLogged, info: { mail } } } as never,
});
const signedIn = [{ domain: "ges.example.com", token: "user-token" }];

const answer = (status: number, body?: unknown) =>
	new Response(body === undefined ? null : JSON.stringify(body), { status });

describe("Search metrics through the portal", () => {
	let fetchMock: jest.SpyInstance;

	beforeEach(() => {
		fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(answer(200, { id: 7 }));
	});
	afterEach(() => jest.restoreAllMocks());

	test("sends a search to GES as the user, with the email of the session and not the one of the body", async () => {
		useApp(signedIn);

		const result = await searchMetrics.do({
			...user(true),
			endpoint: "createSearch",
			body: { query: "перевыпуск", searchSessionId: "s", userEmail: "someone-else@example.com" },
		});

		expect(result).toEqual({ id: 7 });
		const [url, init] = fetchMock.mock.calls[0];
		expect(url).toBe(`${GES}/enterprise/modules/metrics/createSearch`);
		expect(init.headers).toMatchObject({ Authorization: "Bearer user-token" });
		expect(JSON.parse(init.body)).toEqual({
			query: "перевыпуск",
			searchSessionId: "s",
			userEmail: "anna@example.com",
		});
	});

	test("sends the suggestions request with the token of the user", async () => {
		useApp(signedIn);
		fetchMock.mockResolvedValue(answer(200, { suggestions: [{ query: "перевыпуск карты", users: 2 }] }));

		const result = await searchMetrics.do({ ...user(true), endpoint: "getSearchSuggestions", q: "пер вы" });

		expect(result).toEqual({ suggestions: [{ query: "перевыпуск карты", users: 2 }] });
		const [url, init] = fetchMock.mock.calls[0];
		expect(url).toBe(`${GES}/enterprise/modules/metrics/getSearchSuggestions?q=%D0%BF%D0%B5%D1%80%20%D0%B2%D1%8B`);
		expect(init.headers).toMatchObject({ Authorization: "Bearer user-token" });
	});

	test("takes the token of a reader, who has no GES source, from the session itself", async () => {
		useApp([]);
		const reader = Object.create(EnterpriseUser.prototype, {
			isLogged: { value: true },
			info: { value: { mail: "reader@example.com" } },
			token: { value: "reader-token" },
		});
		fetchMock.mockResolvedValue(answer(200, { suggestions: [] }));

		await searchMetrics.do({ ctx: { user: reader } as never, endpoint: "getSearchSuggestions", q: "пер" });

		expect(fetchMock.mock.calls[0][1].headers).toMatchObject({ Authorization: "Bearer reader-token" });
	});

	test("asks GES for no suggestions without a session", async () => {
		useApp([]);

		expect(await searchMetrics.do({ ...user(false), endpoint: "getSearchSuggestions", q: "перевыпуск" })).toEqual(
			{},
		);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	test("still sends the metrics of a reader who has not signed in, without a token", async () => {
		useApp([]);

		await searchMetrics.do({
			...user(false),
			endpoint: "createSearch",
			body: { query: "q", searchSessionId: "s" },
		});

		const [, init] = fetchMock.mock.calls[0];
		expect(init.headers).not.toHaveProperty("Authorization");
		expect(JSON.parse(init.body)).toEqual({ query: "q", searchSessionId: "s" });
	});

	test("sends nothing but the endpoints of the search metrics", async () => {
		useApp(signedIn);

		expect(await searchMetrics.do({ ...user(true), endpoint: "getTableData", body: {} })).toEqual({});
		expect(await searchMetrics.do({ ...user(true), endpoint: "../config/groups/get", body: {} })).toEqual({});
		expect(fetchMock).not.toHaveBeenCalled();
	});

	test("answers empty when GES refuses, is down, or answers without a body", async () => {
		useApp(signedIn);
		fetchMock.mockResolvedValueOnce(answer(500));
		expect(await searchMetrics.do({ ...user(true), endpoint: "createSearch", body: {} })).toEqual({});

		fetchMock.mockRejectedValueOnce(new Error("ECONNREFUSED"));
		expect(await searchMetrics.do({ ...user(true), endpoint: "createSearch", body: {} })).toEqual({});

		fetchMock.mockResolvedValueOnce(answer(204));
		expect(await searchMetrics.do({ ...user(true), endpoint: "updateSearchClick", body: {} })).toEqual({});
	});
});
