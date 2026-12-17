import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import Url from "@core-ui/ApiServices/Types/Url";
import { getQuizRequestErrorCode, requestQuizAttempt } from "@ext/quiz/attempts/quizAttemptRequest";
import { quizAttemptSchema } from "@ext/quiz/logic/quizResponseSchemas";
import DocportalFetcher from "./DocportalFetcher";

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest module marker
	__esModule: true,
	default: () => jest.requireActual("./DocportalFetcher").default,
}));
const originalFetch = global.fetch;
const mockFetch = Object.assign(jest.fn(), { preconnect: jest.fn() });
const url = Url.fromBasePath("/api/quiz/attempts/save", "");
const attempt = { attemptId: 7, remainingSeconds: 40, timeLimitSeconds: 60, draft: [], attemptsLeft: 2 };
beforeEach(() => {
	global.fetch = mockFetch;
	mockFetch.mockReset();
});
afterAll(() => {
	global.fetch = originalFetch;
});

test("legacy fifth-position and common seventh-position signals both reach native fetch", async () => {
	mockFetch.mockResolvedValue({ ok: true, json: async () => attempt });
	const first = new AbortController();
	const second = new AbortController();
	await DocportalFetcher(url, "{}", MimeTypes.json, Method.POST, first.signal);
	// Shared Fetcher is intentionally dynamically typed; exercise its actual calling convention.
	await Reflect.apply(DocportalFetcher, undefined, [
		url,
		"{}",
		MimeTypes.json,
		Method.POST,
		false,
		undefined,
		second.signal,
	]);
	expect(mockFetch.mock.calls[0][1].signal === first.signal).toBe(true);
	expect(mockFetch.mock.calls[1][1].signal === second.signal).toBe(true);
});
test("aborting an attempt request cancels native fetch and preserves AbortError identity", async () => {
	const controller = new AbortController();
	const aborted = new DOMException("aborted", "AbortError");
	mockFetch.mockImplementation(
		(_url, init) =>
			new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(aborted))),
	);
	const request = requestQuizAttempt(url, quizAttemptSchema, controller.signal, {});
	const rejected = expect(request).rejects.toBe(aborted);
	controller.abort();
	await rejected;
});
test("a native network failure remains a translated offline quiz error with its original cause", async () => {
	const cause = new TypeError("Failed to fetch");
	mockFetch.mockRejectedValue(cause);
	await expect(requestQuizAttempt(url, quizAttemptSchema, new AbortController().signal, {})).rejects.toMatchObject({
		code: "offline",
		cause: expect.objectContaining({ cause }),
	});
});
test("serialization and unexpected native failures do not become network errors", async () => {
	const body: Record<string, unknown> = {};
	body.self = body;
	const serialization = requestQuizAttempt(url, quizAttemptSchema, new AbortController().signal, body);
	await expect(serialization).rejects.toBeInstanceOf(TypeError);
	await serialization.catch((error) => expect(getQuizRequestErrorCode(error)).toBeNull());
	expect(mockFetch).not.toHaveBeenCalled();
	const invariant = new Error("invariant");
	mockFetch.mockRejectedValue(invariant);
	await expect(requestQuizAttempt(url, quizAttemptSchema, new AbortController().signal, {})).rejects.toBe(invariant);
});
