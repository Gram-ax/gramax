import Path from "@core/FileProvider/Path/Path";
import EnterpriseUser from "@ext/enterprise/EnterpriseUser";
import type { Answer, CheckAnswer } from "@ext/markdown/elements/answer/types";
import type { Question } from "@ext/markdown/elements/question/types";
import { QuizRequestError } from "@ext/quiz/logic/QuizRequestError";
import { RequiredAnswersMissingError } from "@ext/quiz/logic/restrictToVisible";
import get from "./get";

type Args = Parameters<typeof get.do>[0];

jest.mock("@ext/quiz/logic/ensureQuizTestSnapshot", () => ({ ensureQuizTestSnapshot: async () => 1 }));

jest.mock("@ext/quiz/logic/getIds", () => ({ getArticleId: () => "article", getTestId: async () => 1 }));

const a = (id: string, type: Answer["type"]): Answer => ({ id, title: id, type, correct: null });

const questions = new Map<string, Question>([
	["boss", { id: "boss", title: "boss", type: "user", required: true, answers: { u: a("u", "user") } }],
	["why", { id: "why", title: "why", type: "text", required: true, answers: { w: a("w", "text") } }],
]);

const why: CheckAnswer = { questionId: "why", answersIds: { w: "because" } };
const boss: CheckAnswer = { questionId: "boss", answersIds: { u: [{ email: "boss@test.com", name: "Boss" }] } };

const user = (expiresAt?: number) =>
	new EnterpriseUser(true, { mail: "r@test.com", name: "R", id: "r" }, null, null, null, undefined, "t", expiresAt);

const run = (
	ctxUser: EnterpriseUser,
	answers: CheckAnswer[],
	saveStatus: unknown = "saved",
	previous: unknown = null,
	attemptId?: number,
	mode?: "test" | "survey",
) => {
	const addAnswer =
		saveStatus instanceof Error ? jest.fn().mockRejectedValue(saveStatus) : jest.fn().mockResolvedValue(saveStatus);
	const getTestResult = jest
		.fn()
		.mockResolvedValue(previous ?? { supportsAttempts: true, result: null, attempt: null, attemptsLeft: null });
	const article = {
		props: { quiz: attemptId ? { timeLimit: 1 } : { mode } },
		getTitle: () => "Quiz",
		parsedContent: {
			isNull: async () => false,
			read: async (read: (parsed: { parsedContext: { questions: Map<string, Question> } }) => unknown) =>
				read({ parsedContext: { questions } }),
		},
	};
	const catalog = { name: "catalog", findItemByItemPath: () => article, repo: { gvc: {} } };
	const workspace = {
		config: async () => ({ enterprise: { gesUrl: "https://ges", modules: { quiz: true } } }),
		getCatalog: async () => catalog,
		path: () => "workspace",
	};
	Reflect.set(get, "_app", { wm: { current: () => workspace } });
	Reflect.set(get, "_commands", {
		enterprise: {
			quiz: {
				test: { exist: { do: async () => true } },
				answer: { add: { do: addAnswer } },
				getTestResult: { do: getTestResult },
			},
		},
	});
	const result = get.do({
		ctx: { user: ctxUser } as unknown as Args["ctx"],
		catalogName: "catalog",
		articlePath: new Path("a.md"),
		answers,
		attemptId,
	});
	return { result, addAnswer, getTestResult };
};

describe("quiz/answers/get command", () => {
	test.each(["test", "survey"] as const)(
		"accepted %s submission never rejects because a later state read fails",
		async (mode) => {
			const initial = { supportsAttempts: true, result: null, attempt: null, attemptsLeft: 2 };
			const { result, getTestResult, addAnswer } = run(user(), [why, boss], "saved", initial, undefined, mode);
			getTestResult.mockResolvedValueOnce(initial).mockRejectedValueOnce(new QuizRequestError("offline"));
			await expect(result).resolves.toMatchObject({ selectedAnswers: [why, boss] });
			expect(addAnswer).toHaveBeenCalledTimes(1);
			expect(getTestResult).toHaveBeenCalledTimes(1);
		},
	);

	test("old-server unlimited submission keeps its legacy result without an extra state read", async () => {
		const previous = { supportsAttempts: false, result: null, attempt: null, attemptsLeft: null };
		const { result, getTestResult } = run(user(), [why, boss], "saved", previous);
		await expect(result).resolves.toMatchObject({ selectedAnswers: [why, boss] });
		expect(getTestResult).toHaveBeenCalledTimes(1);
	});

	test("a signed-in user must answer a required employee question", async () => {
		const { result, addAnswer } = run(user(), [why]);
		await expect(result).rejects.toBeInstanceOf(RequiredAnswersMissingError);
		expect(addAnswer).not.toHaveBeenCalled();
	});

	test("a guest submits without the employee question and its answer is not saved", async () => {
		const { result, addAnswer } = run(user(Date.now() + 60_000), [why, boss]);
		await result;
		expect(addAnswer.mock.calls[0][0].answer.answers).toEqual([why]);
	});

	test("a guest still has to answer other required questions", async () => {
		const { result } = run(user(Date.now() + 60_000), [boss]);
		await expect(result).rejects.toEqual(new RequiredAnswersMissingError(["why"]));
	});

	test("returns the previous result when the server refuses a repeat answer", async () => {
		const previous = {
			supportsAttempts: true,
			result: { passed: true, questions: [], selectedAnswers: [] },
			attempt: null,
			attemptsLeft: 0,
		};
		const { result, getTestResult } = run(user(), [why, boss], "exists", previous);
		await expect(result).resolves.toEqual({
			alreadyAnswered: true,
			passed: null,
			questions: [],
			readerState: previous,
		});
		expect(getTestResult).toHaveBeenCalledTimes(2);
	});

	test("reports an already answered state when the refused repeat has no stored result", async () => {
		const { result } = run(user(), [why, boss], "exists", null);
		await expect(result).resolves.toMatchObject({
			passed: null,
			questions: [],
			alreadyAnswered: true,
			readerState: { result: null },
		});
	});
	test.each([{ submitted: [] }, { submitted: [why, boss] }])(
		"timed input reaches GES and returns its persisted draft verdict: %j",
		async ({ submitted }) => {
			const saved = {
				result: {
					id: 3,
					answers: [why],
					score: 0,
					successful: false,
					startedAt: "start",
					submittedAt: "end",
					timedOut: true,
				},
				attemptsLeft: 0,
			};
			const { result, addAnswer } = run(user(), submitted, saved, undefined, 2);
			await expect(result).resolves.toMatchObject({
				selectedAnswers: [why],
				passed: false,
				score: 0,
				timedOut: true,
				attemptsLeft: 0,
			});
			expect(addAnswer.mock.calls[0][0].answer.attemptId).toBe(2);
		},
	);
	test("empty persisted timed result remains finished", async () => {
		const saved = {
			result: {
				id: 3,
				answers: [],
				score: 0,
				successful: false,
				startedAt: "start",
				submittedAt: "end",
				timedOut: true,
			},
			attemptsLeft: 0,
		};
		await expect(run(user(), [why, boss], saved, undefined, 2).result).resolves.toMatchObject({
			selectedAnswers: [],
			passed: false,
			timedOut: true,
		});
	});
	test.each(["attempts-exhausted", "attempt-closed", "version-changed"] as const)(
		"%s returns refreshed reader state",
		async (code) => {
			const { result, getTestResult } = run(user(), [why, boss], new QuizRequestError(code));
			await expect(result).resolves.toMatchObject({
				alreadyAnswered: true,
				readerState: { supportsAttempts: true },
			});
			expect(getTestResult).toHaveBeenCalledTimes(2);
		},
	);
	test("network failure cannot produce a finished result", async () => {
		await expect(run(user(), [why, boss], new QuizRequestError("offline")).result).rejects.toMatchObject({
			code: "offline",
		});
	});
});

test("timed submission does not read latest state before submitting", async () => {
	const { result, getTestResult } = run(
		user(),
		[why, boss],
		{
			result: {
				id: 1,
				answers: [],
				score: 0,
				successful: false,
				timedOut: true,
				startedAt: null,
				submittedAt: "2026-11-05T00:00:00Z",
			},
			attemptsLeft: 1,
		},
		null,
		2,
	);
	await result;
	expect(getTestResult).not.toHaveBeenCalled();
});
