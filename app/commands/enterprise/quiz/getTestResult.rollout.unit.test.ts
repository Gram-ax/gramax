/** @jest-environment node */
import Path from "@core/FileProvider/Path/Path";
import getTestResult from "./getTestResult";

jest.mock("@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData", () => ({
	getEnterpriseSourceData: () => ({ token: "reader-token" }),
}));
const modern = { data: null, result: null, attempt: null, attemptsLeft: null };
const run = (settings: Record<string, unknown> = { timeLimit: 1, canRetake: true }) => {
	const article = {
		ref: { path: { value: "quiz.md" } },
		props: { quiz: settings },
		getTitle: () => "Quiz",
		parsedContent: {
			read: async (fn: (value: unknown) => unknown) => fn({ parsedContext: { questions: new Map() } }),
		},
	};
	const catalog = {
		name: "docs",
		repo: { gvc: { isInit: async () => true, getHeadCommit: async () => "head" } },
		findItemByItemPath: () => article,
	};
	const workspace = {
		config: async () => ({ enterprise: { gesUrl: "https://paired-ges", modules: { quiz: true } } }),
		getCatalog: async () => catalog,
		path: () => "workspace",
	};
	Reflect.set(getTestResult, "_app", { wm: { current: () => workspace }, rp: { getSourceDatas: () => [] } });
	return getTestResult.do({
		ctx: { user: { info: { mail: "reader@example.test" } } } as never,
		catalogName: "docs",
		articlePath: new Path("quiz.md"),
	});
};
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
afterEach(() => jest.restoreAllMocks());
it.each([response({ data: null }), response(null, 404)])(
	"valid old GES remains unsupported for timed attempts",
	async (res) => {
		const fetch = jest.spyOn(global, "fetch").mockResolvedValue(res);
		await expect(run()).resolves.toEqual({
			supportsAttempts: false,
			result: null,
			attempt: null,
			attemptsLeft: null,
		});
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(fetch.mock.calls[0][0]).toContain("answer/latest");
		expect(fetch.mock.calls[0][1].headers).toMatchObject({ Authorization: "Bearer reader-token" });
	},
);
it("modern GES supports timed attempts through the reader token", async () => {
	const fetch = jest.spyOn(global, "fetch").mockResolvedValue(response(modern));
	await expect(run()).resolves.toEqual({
		supportsAttempts: true,
		result: null,
		attempt: null,
		attemptsLeft: null,
	});
	expect(fetch).toHaveBeenCalledTimes(1);
	expect(fetch.mock.calls[0][1].headers).toMatchObject({ Authorization: "Bearer reader-token" });
});
it.each([
	[403, "unauthorized"],
	[500, "unavailable"],
	[503, "unavailable"],
])("HTTP %s remains %s instead of unsupported", async (status, code) => {
	jest.spyOn(global, "fetch").mockResolvedValue(response({}, status as number));
	await expect(run()).rejects.toMatchObject({ code });
});
it("network failure stays offline instead of unsupported", async () => {
	jest.spyOn(global, "fetch").mockRejectedValue(new TypeError("network unavailable"));
	await expect(run()).rejects.toMatchObject({ code: "offline" });
});
it.each([{}, { data: null, attemptsLeft: null }])("malformed response %p is never unsupported", async (body) => {
	jest.spyOn(global, "fetch").mockResolvedValue(response(body));
	await expect(run()).rejects.toMatchObject({ code: "malformed" });
});
it("unrestricted modern GES remains usable", async () => {
	jest.spyOn(global, "fetch").mockResolvedValue(response(modern));
	await expect(run({ mode: "test", canRetake: true })).resolves.toEqual({
		supportsAttempts: true,
		result: null,
		attempt: null,
		attemptsLeft: null,
	});
});
it("unrestricted old GES with a stored empty answer remains compatible", async () => {
	jest.spyOn(global, "fetch").mockResolvedValue(response({ data: [] }));
	await expect(run({ mode: "survey", canRetake: true })).resolves.toMatchObject({
		supportsAttempts: false,
		result: expect.any(Object),
	});
});
