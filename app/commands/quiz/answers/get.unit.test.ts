import Path from "@core/FileProvider/Path/Path";
import EnterpriseUser from "@ext/enterprise/EnterpriseUser";
import type { Answer, CheckAnswer } from "@ext/markdown/elements/answer/types";
import type { Question } from "@ext/markdown/elements/question/types";
import { RequiredAnswersMissingError } from "@ext/quiz/logic/restrictToVisible";
import get from "./get";

type Args = Parameters<typeof get.do>[0];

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

const run = (ctxUser: EnterpriseUser, answers: CheckAnswer[]) => {
	const addAnswer = jest.fn();
	const article = {
		props: { quiz: {} },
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
		enterprise: { quiz: { test: { exist: { do: async () => true } }, answer: { add: { do: addAnswer } } } },
	});
	const result = get.do({
		ctx: { user: ctxUser } as unknown as Args["ctx"],
		catalogName: "catalog",
		articlePath: new Path("a.md"),
		answers,
	});
	return { result, addAnswer };
};

describe("quiz/answers/get command", () => {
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
});
