/** @jest-environment node */
import EnterpriseApi from "./EnterpriseApi";

const latest = { data: null, result: null, attempt: null, attemptsLeft: null };
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("quiz transport compatibility", () => {
	const api = new EnterpriseApi("https://ges");
	afterEach(() => jest.restoreAllMocks());
	test.each([0, null])("own attemptsLeft %s advertises support", async (attemptsLeft) => {
		jest.spyOn(global, "fetch").mockResolvedValue(response({ ...latest, attemptsLeft }));
		await expect(api.getLatestQuizAnswer("token", 1, [], "a@b", {})).resolves.toEqual({
			...latest,
			attemptsLeft,
			supportsAttempts: true,
		});
	});
	test.each([response({ data: [] }), response(null, 404)])("only old data or 404 are unsupported", async (res) => {
		jest.spyOn(global, "fetch").mockResolvedValue(res);
		await expect(api.getLatestQuizAnswer("token", 1, [], "a@b")).resolves.toMatchObject({
			supportsAttempts: false,
		});
	});
	test.each([403, 503])("HTTP %s is an error", async (status) => {
		jest.spyOn(global, "fetch").mockResolvedValue(response({}, status));
		await expect(api.getLatestQuizAnswer("token", 1, [], "a@b")).rejects.toThrow();
	});
	test("network failure is an error", async () => {
		jest.spyOn(global, "fetch").mockRejectedValue(new TypeError("network down"));
		await expect(api.getLatestQuizAnswer("token", 1, [], "a@b")).rejects.toThrow();
	});
	test.each(["add", "save", "latest"] as const)(
		"%s serialization failure remains a programming error",
		async (operation) => {
			const error = new TypeError("broken serializer");
			const payload: [] = [];
			Object.defineProperty(payload, "toJSON", {
				value: () => {
					throw error;
				},
			});
			const fetchMock = jest.spyOn(global, "fetch");
			const request =
				operation === "add"
					? api.addQuizAnswer("token", { test_id: 1, user_mail: "a@b", answers: payload })
					: operation === "save"
						? api.saveQuizAttempt("token", 2, payload)
						: api.getLatestQuizAnswer("token", 1, payload, "a@b");
			await expect(request).rejects.toBe(error);
			expect(fetchMock).not.toHaveBeenCalled();
		},
	);

	test.each([{}, { data: null, attemptsLeft: null }, { ...latest, attemptsLeft: "0" }])(
		"malformed DTO is an error",
		async (body) => {
			jest.spyOn(global, "fetch").mockResolvedValue(response(body));
			await expect(api.getLatestQuizAnswer("token", 1, [], "a@b")).rejects.toThrow();
		},
	);
	test("start 404 gives unsupported error", async () => {
		jest.spyOn(global, "fetch").mockResolvedValue(response({}, 404));
		await expect(api.startQuizAttempt("token", 1)).rejects.toMatchObject({ code: "unsupported" });
	});
	test("save sends draft and preserves state", async () => {
		const attempt = { attemptId: 2, remainingSeconds: 20, timeLimitSeconds: 60, draft: [], attemptsLeft: 0 };
		const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(response(attempt));
		await expect(api.saveQuizAttempt("token", 2, [])).resolves.toEqual(attempt);
		expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({ attemptId: 2, answers: [] });
	});
	test("timed submit returns persisted empty answers and verdict", async () => {
		const result = {
			id: 3,
			answers: [],
			score: 0,
			successful: false,
			startedAt: "2026-01-01T00:00:00Z",
			submittedAt: "2026-01-01T00:01:00Z",
			timedOut: true,
		};
		jest.spyOn(global, "fetch").mockResolvedValue(response({ result, attemptsLeft: 0 }));
		await expect(
			api.addQuizAnswer("token", { test_id: 1, user_mail: "a@b", answers: [], attemptId: 2 }),
		).resolves.toEqual({ result, attemptsLeft: 0 });
	});
	test("old plain Conflict still represents duplicate untimed submission", async () => {
		jest.spyOn(global, "fetch").mockResolvedValue(new Response("Conflict", { status: 409 }));
		await expect(api.addQuizAnswer("token", { test_id: 1, user_mail: "a@b", answers: [] })).resolves.toBe("exists");
	});

	test("known conflict retains machine code", async () => {
		jest.spyOn(global, "fetch").mockResolvedValue(response({ code: "version-changed", message: "internal" }, 409));
		await expect(api.addQuizAnswer("token", { test_id: 1, user_mail: "a@b", answers: [] })).rejects.toMatchObject({
			code: "version-changed",
		});
	});

	test.each([
		["plain Bad Request", new Response("Bad Request", { status: 400 })],
		["empty 400 body", new Response("", { status: 400 })],
	])("non-JSON 400 (%s) maps to invalid instead of malformed", async (_, res) => {
		jest.spyOn(global, "fetch").mockResolvedValue(res);
		await expect(api.getLatestQuizAnswer("token", 1, [], "a@b")).rejects.toMatchObject({
			code: "invalid",
		});
	});

	test("plain text 409 on test/add maps to invalid instead of malformed", async () => {
		jest.spyOn(global, "fetch").mockResolvedValue(new Response("Conflict", { status: 409 }));
		await expect(
			api.addQuizTest("token", {
				id: 1,
				articleId: 1,
				catalogName: "catalog",
				articlePath: "quiz.md",
				title: "Quiz",
				questionsCount: 0,
				questions: [],
				settings: {},
			}),
		).rejects.toMatchObject({ code: "invalid" });
	});

	test("structured JSON 400 retains machine code", async () => {
		jest.spyOn(global, "fetch").mockResolvedValue(response({ code: "invalid-answers", message: "bad" }, 400));
		await expect(api.getLatestQuizAnswer("token", 1, [], "a@b")).rejects.toMatchObject({
			code: "invalid-answers",
		});
	});

	test("non-JSON 200 response still maps to malformed", async () => {
		jest.spyOn(global, "fetch").mockResolvedValue(new Response("Bad", { status: 200 }));
		await expect(api.getLatestQuizAnswer("token", 1, [], "a@b")).rejects.toMatchObject({
			code: "malformed",
		});
	});
});
