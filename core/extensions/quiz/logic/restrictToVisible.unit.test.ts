import type { Answer } from "@ext/markdown/elements/answer/types";
import type { Question } from "@ext/markdown/elements/question/types";
import { getQuizResult } from "./getQuizResult";
import {
	assertRequiredAnswered,
	findUnansweredRequired,
	RequiredAnswersMissingError,
	restrictToVisible,
} from "./restrictToVisible";

const q = (question: Partial<Question> & Pick<Question, "id" | "type" | "answers">): Question => ({
	title: question.id,
	...question,
});
const a = (id: string, extra: Partial<Answer> = {}): Answer => ({
	id,
	title: id,
	type: "radio",
	correct: null,
	...extra,
});

const questions = new Map<string, Question>([
	["city", q({ id: "city", type: "one", answers: { msk: a("msk", { correct: true }), kzn: a("kzn") } })],
	["why", q({ id: "why", type: "text", required: true, showIf: ["kzn"], answers: { w: a("w", { type: "text" }) } })],
	[
		"office",
		q({
			id: "office",
			type: "one",
			answers: {
				o1: a("o1", { showIf: ["msk"], correct: true }),
				o3: a("o3", { showIf: ["kzn"], correct: true }),
			},
		}),
	],
]);

const blocked = new Map<string, Question>([
	["city", q({ id: "city", type: "one", answers: { msk: a("msk"), kzn: a("kzn") } })],
	["office", q({ id: "office", type: "one", required: true, answers: { o1: a("o1", { showIf: ["msk"] }) } })],
]);

describe("restrictToVisible", () => {
	it("drops answers to hidden questions, hidden answers and unknown questions", () => {
		const { answers } = restrictToVisible(questions, [
			{ questionId: "city", answersIds: { msk: true } },
			{ questionId: "why", answersIds: { w: "text" } },
			{ questionId: "office", answersIds: { o1: true, o3: true } },
			{ questionId: "ghost", answersIds: { g: true } },
		]);
		expect(answers).toEqual([
			{ questionId: "city", answersIds: { msk: true } },
			{ questionId: "office", answersIds: { o1: true } },
		]);
	});

	it("keeps only visible answers in the scored questions", () => {
		const { questions: visible } = restrictToVisible(questions, [
			{ questionId: "city", answersIds: { msk: true } },
		]);
		expect([...visible.keys()]).toEqual(["city", "office"]);
		expect(Object.keys(visible.get("office").answers)).toEqual(["o1"]);
	});

	it("drops an answer filed under a question it does not belong to", () => {
		const { answers } = restrictToVisible(questions, [{ questionId: "city", answersIds: { msk: true, o1: true } }]);
		expect(answers).toEqual([{ questionId: "city", answersIds: { msk: true } }]);
	});

	it("drops a question blocked by an unanswered parent", () => {
		const { questions: visible, answers } = restrictToVisible(blocked, [
			{ questionId: "office", answersIds: { o1: true } },
		]);
		expect([...visible.keys()]).toEqual(["city"]);
		expect(answers).toEqual([]);
	});

	it("does not throw on a visible empty required question", () => {
		expect(() => restrictToVisible(questions, [{ questionId: "city", answersIds: { kzn: true } }])).not.toThrow();
	});

	it("passes the all-correct mode when a correct option is hidden", () => {
		const { questions: visible, answers } = restrictToVisible(questions, [
			{ questionId: "city", answersIds: { msk: true } },
			{ questionId: "office", answersIds: { o1: true } },
		]);
		expect(getQuizResult(visible, answers).passed).toBe(true);
	});
});

describe("findUnansweredRequired", () => {
	it("lists a visible required question left empty", () => {
		expect(findUnansweredRequired(questions, [{ questionId: "city", answersIds: { kzn: true } }])).toEqual(["why"]);
		expect(
			findUnansweredRequired(questions, [
				{ questionId: "city", answersIds: { kzn: true } },
				{ questionId: "why", answersIds: { w: "" } },
			]),
		).toEqual(["why"]);
	});

	it("does not require a hidden question", () => {
		expect(findUnansweredRequired(questions, [{ questionId: "city", answersIds: { msk: true } }])).toEqual([]);
	});

	it("does not require a question blocked by an unanswered parent", () => {
		expect(findUnansweredRequired(blocked, [])).toEqual([]);
		expect(findUnansweredRequired(blocked, [{ questionId: "city", answersIds: { msk: true } }])).toEqual([
			"office",
		]);
	});

	it("is satisfied by a visible answer", () => {
		expect(
			findUnansweredRequired(questions, [
				{ questionId: "city", answersIds: { kzn: true } },
				{ questionId: "why", answersIds: { w: "because" } },
			]),
		).toEqual([]);
	});
});

describe("assertRequiredAnswered", () => {
	it("does not require a hidden required question", () => {
		expect(() =>
			assertRequiredAnswered(questions, [{ questionId: "city", answersIds: { msk: true } }]),
		).not.toThrow();
	});

	it("rejects a visible empty required question with its id", () => {
		expect(() => assertRequiredAnswered(questions, [{ questionId: "city", answersIds: { kzn: true } }])).toThrow(
			new RequiredAnswersMissingError(["why"]),
		);
	});
});
