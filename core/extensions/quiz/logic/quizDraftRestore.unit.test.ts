import { createQuestionsStore, type StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import type { StoredQuizResult } from "@ext/quiz/models/types";

jest.mock("@ui-kit/Toast", () => ({ toast: jest.fn() }));

const question: StoredQuestion = {
	id: "q1",
	order: 0,
	title: "q1",
	type: "one",
	answers: { a: { id: "a", title: "A", value: false }, b: { id: "b", title: "B", value: false } },
	selectedAnswers: {},
};

const result: StoredQuizResult = {
	passed: true,
	questions: [{ questionId: "q1", isCorrect: true, correctAnswersIds: ["a"] }],
	selectedAnswers: [{ questionId: "q1", answersIds: { a: true } }],
};

const setup = () => createQuestionsStore({ q1: question });

describe("restoring a quiz draft", () => {
	test("puts the saved answers back and lets the reader continue", () => {
		const store = setup();
		store.getState().restoreDraft({ q1: { b: true } }, false);

		expect(store.getState().questions.q1.selectedAnswers).toEqual({ b: true });
		expect(store.getState().state).toMatchObject({ type: "answering", retaking: false });
		expect(store.getState().previousResult).toBeNull();
	});

	test("ignores a saved value that does not fit the question", () => {
		const store = setup();
		store.getState().restoreDraft({ q1: { b: "yes" } }, false);

		expect(store.getState().questions.q1.selectedAnswers).toEqual({});
	});

	test("after a reload a retake draft wins over the stored result, which stays one click away", () => {
		const store = setup();
		store.getState().restoreDraft({ q1: { b: true } }, true, result);

		expect(store.getState().state).toMatchObject({ type: "answering", retaking: true });
		expect(store.getState().questions.q1.selectedAnswers).toEqual({ b: true });

		store.getState().cancelRetake();
		expect(store.getState().state).toMatchObject({ type: "finished", passed: true });
		expect(store.getState().questions.q1.selectedAnswers).toEqual({ a: true });
		expect(store.getState().previousResult).toBeNull();
	});

	test("cancelling an in-session retake returns to the finished attempt", () => {
		const store = setup();
		store.getState().restoreStoredAnswers(result);
		store.getState().resetStore();
		store.getState().selectAnswer("q1", "b", true);
		expect(store.getState().state.retaking).toBe(true);

		store.getState().cancelRetake();
		expect(store.getState().state.type).toBe("finished");
		expect(store.getState().questions.q1.selectedAnswers).toEqual({ a: true });
	});

	test("a submitted retake is final: nothing to go back to", () => {
		const store = setup();
		store.getState().restoreStoredAnswers(result);
		store.getState().resetStore();
		store.getState().setState({ type: "finished", passed: false });

		expect(store.getState().state.retaking).toBe(false);
		expect(store.getState().previousResult).toBeNull();
	});
});
