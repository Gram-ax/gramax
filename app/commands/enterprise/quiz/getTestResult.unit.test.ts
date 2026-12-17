import Path from "@core/FileProvider/Path/Path";
import type { CheckAnswer } from "@ext/markdown/elements/answer/types";
import type { Question } from "@ext/markdown/elements/question/types";
import getTestResult from "./getTestResult";

type GetTestResultArgs = Parameters<typeof getTestResult.do>[0];

let mockToken: string = "token";

const mockGetLatestQuizAnswer = jest.fn();
const mockGetQuizTestByUser = jest.fn();

jest.mock("@ext/enterprise/EnterpriseApi", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn().mockImplementation(() => ({
		getLatestQuizAnswer: mockGetLatestQuizAnswer,
		getQuizTestByUser: mockGetQuizTestByUser,
	})),
}));
jest.mock("@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData", () => ({
	getEnterpriseSourceData: () => ({ token: mockToken }),
}));
jest.mock("@ext/quiz/logic/getIds", () => ({ getTestId: async () => 5 }));
jest.mock("@ext/quiz/logic/buildQuizTestSnapshot", () => ({
	buildQuizTestSnapshot: () => ({ articleId: 77, questions: [{ id: "snapshot" }] }),
}));

describe("quiz/getTestResult command", () => {
	beforeEach(() => {
		mockGetLatestQuizAnswer.mockReset();
		mockGetQuizTestByUser.mockReset();
		mockToken = "token";
	});
	const runCommand = (
		gvc: { isInit: jest.Mock; getHeadCommit?: jest.Mock },
		questions?: Map<string, Question>,
		quiz?: { showAnswers?: boolean; countOfCorrectAnswers?: number; timeLimit?: number; maxAttempts?: number },
		mail = "user@example.com",
	) => {
		const article = {
			ref: { path: { value: "a.md" } },
			props: { quiz },
			parsedContent: {
				read: async (read: (parsed: { parsedContext: { questions: Map<string, Question> } }) => unknown) =>
					read({ parsedContext: { questions } }),
			},
		};
		const catalog = {
			name: "new-catalog-2",
			findItemByItemPath: () => article,
			repo: { gvc },
		};
		const workspace = {
			config: async () => ({ enterprise: { gesUrl: "https://ges", modules: { quiz: true } } }),
			getCatalog: async () => catalog,
			path: () => "workspace",
		};

		Reflect.set(getTestResult, "_app", {
			wm: { current: () => workspace },
			rp: { getSourceDatas: () => [] },
		});

		return getTestResult.do({
			ctx: { user: { info: { mail } } } as unknown as GetTestResultArgs["ctx"],
			catalogName: "new-catalog-2",
			articlePath: new Path("a.md"),
		});
	};

	it("returns an empty state without calling getHeadCommit when the repo is not initialized", async () => {
		const isInit = jest.fn().mockResolvedValue(false);
		const getHeadCommit = jest.fn().mockRejectedValue(new Error("could not find repository"));

		await expect(runCommand({ isInit, getHeadCommit })).resolves.toEqual({
			supportsAttempts: false,
			result: null,
			attempt: null,
			attemptsLeft: null,
		});
		expect(isInit).toHaveBeenCalled();
		expect(getHeadCommit).not.toHaveBeenCalled();
	});

	it("scores a restored result without hidden correct options", async () => {
		const option = (id: string, showIf?: string[], correct = false) => ({
			id,
			title: id,
			type: "radio" as const,
			correct,
			showIf,
		});
		const questions = new Map<string, Question>([
			["city", { id: "city", title: "city", type: "one", answers: { msk: option("msk"), kzn: option("kzn") } }],
			[
				"office",
				{
					id: "office",
					title: "office",
					type: "one",
					answers: { o1: option("o1", ["msk"], true), o3: option("o3", ["kzn"], true) },
				},
			],
		]);
		const stored: CheckAnswer[] = [
			{ questionId: "city", answersIds: { msk: true } },
			{ questionId: "office", answersIds: { o1: true } },
		];
		mockGetLatestQuizAnswer.mockResolvedValue({
			supportsAttempts: true,
			data: stored,
			result: {
				answers: stored,
				score: 2,
				successful: true,
				startedAt: null,
				submittedAt: "2026-01-01T00:00:00Z",
				timedOut: false,
			},
			attempt: null,
			attemptsLeft: null,
		});

		const result = await runCommand({ isInit: jest.fn().mockResolvedValue(true) }, questions, {
			showAnswers: true,
			countOfCorrectAnswers: 1,
		});

		expect(result.result.questions.find((question) => question.questionId === "office")).toEqual({
			questionId: "office",
			isCorrect: true,
			correctAnswersIds: ["o1"],
		});
		expect(result.result.passed).toBe(true);
		expect(mockGetLatestQuizAnswer).toHaveBeenCalledWith(
			"token",
			77,
			[{ id: "snapshot" }],
			"user@example.com",
			undefined,
		);
	});

	describe("against a GES without the latest-answer endpoint", () => {
		const questions = new Map<string, Question>([
			[
				"q",
				{
					id: "q",
					title: "q",
					type: "one",
					answers: { a: { id: "a", title: "a", type: "radio", correct: true } },
				},
			],
		]);
		const stored: CheckAnswer[] = [{ questionId: "q", answersIds: { a: true } }];

		beforeEach(() => {
			mockGetLatestQuizAnswer.mockReset();
			mockGetQuizTestByUser.mockReset();
		});

		it("falls back to the lookup by test id when the latest answer is null", async () => {
			mockGetLatestQuizAnswer.mockResolvedValue({ supportsAttempts: false, data: null });
			mockGetQuizTestByUser.mockResolvedValue(stored);

			const result = await runCommand({ isInit: jest.fn().mockResolvedValue(true) }, questions);

			expect(mockGetQuizTestByUser).toHaveBeenCalledWith("token", 5, "user@example.com");
			expect(result.result.selectedAnswers).toEqual(stored);
		});

		it("does not fall back when the latest answer is found", async () => {
			mockGetLatestQuizAnswer.mockResolvedValue({
				supportsAttempts: true,
				data: stored,
				result: {
					answers: stored,
					score: 2,
					successful: true,
					startedAt: null,
					submittedAt: "2026-01-01T00:00:00Z",
					timedOut: false,
				},
				attempt: null,
				attemptsLeft: null,
			});

			await runCommand({ isInit: jest.fn().mockResolvedValue(true) }, questions);

			expect(mockGetQuizTestByUser).not.toHaveBeenCalled();
		});
	});
	test("empty saved modern result is finished and uses server verdict", async () => {
		mockGetLatestQuizAnswer.mockResolvedValue({
			supportsAttempts: true,
			data: [],
			result: {
				answers: [],
				score: 0,
				successful: false,
				startedAt: "start",
				submittedAt: "end",
				timedOut: true,
			},
			attempt: null,
			attemptsLeft: 0,
		});
		const state = await runCommand({ isInit: jest.fn().mockResolvedValue(true) }, new Map());
		expect(state).toMatchObject({
			supportsAttempts: true,
			attemptsLeft: 0,
			result: { selectedAnswers: [], passed: false, timedOut: true },
		});
		expect(mockGetQuizTestByUser).not.toHaveBeenCalled();
	});
	test("unsupported restricted form does not load legacy answers", async () => {
		mockGetLatestQuizAnswer.mockResolvedValue({ supportsAttempts: false, data: null });
		mockGetQuizTestByUser.mockClear();
		await expect(
			runCommand({ isInit: jest.fn().mockResolvedValue(true) }, new Map(), { timeLimit: 1 }),
		).resolves.toMatchObject({ supportsAttempts: false, result: null });
		expect(mockGetQuizTestByUser).not.toHaveBeenCalled();
	});
	test.each([new Error("503"), new TypeError("network")])("failure never calls old fallback", async (error) => {
		mockGetLatestQuizAnswer.mockRejectedValue(error);
		mockGetQuizTestByUser.mockClear();
		await expect(runCommand({ isInit: jest.fn().mockResolvedValue(true) }, new Map())).rejects.toBe(error);
		expect(mockGetQuizTestByUser).not.toHaveBeenCalled();
	});
	test("missing reader token is unauthorized, not old GES", async () => {
		mockToken = null;
		await expect(runCommand({ isInit: jest.fn().mockResolvedValue(true) }, new Map())).rejects.toMatchObject({
			code: "unauthorized",
		});
		expect(mockGetLatestQuizAnswer).not.toHaveBeenCalled();
	});
	test("missing reader mail is unauthorized, not old GES", async () => {
		await expect(
			runCommand({ isInit: jest.fn().mockResolvedValue(true) }, new Map(), {}, ""),
		).rejects.toMatchObject({ code: "unauthorized" });
	});
	test("restricted quiz cannot treat uninitialized repository as old GES", async () => {
		await expect(
			runCommand({ isInit: jest.fn().mockResolvedValue(false) }, new Map(), { timeLimit: 1 }),
		).rejects.toMatchObject({ code: "unavailable" });
	});
});
