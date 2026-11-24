import Path from "@core/FileProvider/Path/Path";
import type { CheckAnswer } from "@ext/markdown/elements/answer/types";
import type { Question } from "@ext/markdown/elements/question/types";
import getTestResult from "./getTestResult";

type GetTestResultArgs = Parameters<typeof getTestResult.do>[0];

const mockGetQuizTestByUser = jest.fn();

jest.mock("@ext/enterprise/EnterpriseApi", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn().mockImplementation(() => ({ getQuizTestByUser: mockGetQuizTestByUser })),
}));
jest.mock("@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData", () => ({
	getEnterpriseSourceData: () => ({ token: "token" }),
}));
jest.mock("@ext/quiz/logic/getIds", () => ({ getTestId: async () => 1 }));

describe("quiz/getTestResult command", () => {
	const runCommand = (
		gvc: { isInit: jest.Mock; getHeadCommit?: jest.Mock },
		questions?: Map<string, Question>,
		quiz?: { showAnswers?: boolean; countOfCorrectAnswers?: number },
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
			ctx: { user: { info: { mail: "user@ics-it.ru" } } } as unknown as GetTestResultArgs["ctx"],
			catalogName: "new-catalog-2",
			articlePath: new Path("a.md"),
		});
	};

	it("returns null without calling getHeadCommit when the repo is not initialized", async () => {
		const isInit = jest.fn().mockResolvedValue(false);
		const getHeadCommit = jest.fn().mockRejectedValue(new Error("could not find repository"));

		await expect(runCommand({ isInit, getHeadCommit })).resolves.toBeNull();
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
		mockGetQuizTestByUser.mockResolvedValue(stored);

		const result = await runCommand({ isInit: jest.fn().mockResolvedValue(true) }, questions, {
			showAnswers: true,
			countOfCorrectAnswers: 1,
		});

		expect(result.questions.find((question) => question.questionId === "office")).toEqual({
			questionId: "office",
			isCorrect: true,
			correctAnswersIds: ["o1"],
		});
		expect(result.passed).toBe(true);
	});
});
