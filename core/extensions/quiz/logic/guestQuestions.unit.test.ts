import type { Answer, CheckAnswer } from "@ext/markdown/elements/answer/types";
import type { Question } from "@ext/markdown/elements/question/types";
import { optionalForGuest, restrictToGuest } from "./guestQuestions";
import { findUnansweredRequired, restrictToVisible } from "./restrictToVisible";

const a = (id: string, type: Answer["type"]): Answer => ({ id, title: id, type, correct: null });

const questions = new Map<string, Question>([
	["boss", { id: "boss", title: "boss", type: "user", required: true, answers: { u: a("u", "user") } }],
	["why", { id: "why", title: "why", type: "text", required: true, answers: { w: a("w", "text") } }],
]);

const answers: CheckAnswer[] = [
	{ questionId: "boss", answersIds: { u: [{ email: "boss@test.com", name: "Boss" }] } },
	{ questionId: "why", answersIds: { w: "because" } },
];

describe("guest questions", () => {
	test("only an employee question stops being required for a guest", () => {
		expect(optionalForGuest({ type: "user", required: true })).toEqual({ type: "user", required: false });
		const text = { type: "text" as const, required: true };
		expect(optionalForGuest(text)).toBe(text);
	});

	test("a guest's employee answer is dropped before it is scored or saved", () => {
		const guest = restrictToGuest(questions, answers);
		expect(guest.answers).toEqual([{ questionId: "why", answersIds: { w: "because" } }]);
		expect(restrictToVisible(guest.questions, guest.answers).answers).toEqual(guest.answers);
	});

	test("an unanswered employee question does not block a guest, other required ones still do", () => {
		expect(findUnansweredRequired(questions, [])).toEqual(["boss", "why"]);
		const guest = restrictToGuest(questions, []);
		expect(findUnansweredRequired(guest.questions, guest.answers)).toEqual(["why"]);
	});

	test("the source questions keep their required flag", () => {
		restrictToGuest(questions, answers);
		expect(questions.get("boss")?.required).toBe(true);
	});
});
