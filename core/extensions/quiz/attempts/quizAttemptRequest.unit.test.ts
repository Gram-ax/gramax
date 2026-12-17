import Url from "@core-ui/ApiServices/Types/Url";
import serializeError from "@ext/errorHandlers/logic/serializeError";
import NetworkError from "@ext/errorHandlers/network/NetworkError";
import { QuizRequestError } from "@ext/quiz/logic/QuizRequestError";
import { quizAttemptSchema } from "@ext/quiz/logic/quizResponseSchemas";
import { getQuizRequestErrorCode, requestQuizAttempt } from "./quizAttemptRequest";

const mockFetch = jest.fn();
jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest module marker
	__esModule: true,
	default: () => mockFetch,
}));
const url = Url.fromBasePath("/api/quiz/attempts/save", "");
const attempt = { attemptId: 7, remainingSeconds: 40, timeLimitSeconds: 60, draft: [], attemptsLeft: 2 };
describe("attempt command request", () => {
	test("preserves serialized outer quiz code and cause when the HTTP promise rejects", async () => {
		const error = serializeError(new QuizRequestError("attempt-closed", new Error("technical detail")));
		mockFetch.mockResolvedValue({ ok: false, status: 400, json: async () => error });
		const signal = new AbortController().signal;
		await expect(requestQuizAttempt(url, quizAttemptSchema, signal, { attemptId: 7, answers: [] })).rejects.toEqual(
			error,
		);
		expect(getQuizRequestErrorCode(error)).toBe("attempt-closed");
		expect(mockFetch.mock.calls.at(-1)[6]).toBe(signal);
	});
	test("unknown nested causes cannot masquerade as expected quiz errors", () => {
		expect(getQuizRequestErrorCode({ cause: new QuizRequestError("offline") })).toBeNull();
		expect(getQuizRequestErrorCode({ props: { quizCode: "invented" } })).toBeNull();
	});
	test("validates success instead of treating undefined save output as acknowledged", async () => {
		mockFetch.mockResolvedValue({ ok: true, status: 200, json: async () => undefined });
		await expect(
			requestQuizAttempt(url, quizAttemptSchema, new AbortController().signal, {}),
		).rejects.toMatchObject({ code: "malformed" });
	});
	test("returns a validated attempt and sends JSON", async () => {
		mockFetch.mockResolvedValue({ ok: true, status: 200, json: async () => attempt });
		expect(await requestQuizAttempt(url, quizAttemptSchema, new AbortController().signal, {})).toEqual(attempt);
		expect(mockFetch.mock.calls.at(-1)[1]).toBe("{}");
	});
	test("a fetch network failure is named offline but an unknown error is preserved", async () => {
		mockFetch.mockRejectedValueOnce(new NetworkError());
		await expect(requestQuizAttempt(url, quizAttemptSchema, new AbortController().signal)).rejects.toMatchObject({
			code: "offline",
		});
		const error = new TypeError("invariant");
		mockFetch.mockRejectedValueOnce(error);
		await expect(requestQuizAttempt(url, quizAttemptSchema, new AbortController().signal)).rejects.toBe(error);
	});
});
