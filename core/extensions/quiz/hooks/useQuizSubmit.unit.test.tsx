import { QuestionsContext } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { createQuestionsStore, type StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { act, renderHook } from "@testing-library/react";
import { useQuizSubmit } from "./useQuizSubmit";

const mockSubmit = jest.fn();
jest.mock("@ext/markdown/elements/question/render/logic/QuestionsStore", () => ({
	...jest.requireActual("@ext/markdown/elements/question/render/logic/QuestionsStore"),
	useCheckAnswers: () => mockSubmit,
}));
jest.mock("./useIsGuest", () => ({ useIsGuest: () => false }));

const question: StoredQuestion = {
	id: "q",
	title: "Q",
	order: 0,
	type: "one",
	isRequired: true,
	answers: { a: { id: "a", value: false } },
	selectedAnswers: {},
};
test("manual validation reads current answers even before React rerenders", () => {
	mockSubmit.mockClear();
	const questions = createQuestionsStore({ q: question });
	questions.getState().setState({ type: "answering" });
	global.CSS = { escape: (value: string) => value } as typeof CSS;
	const { result } = renderHook(useQuizSubmit, {
		wrapper: ({ children }) => <QuestionsContext.Provider value={questions}>{children}</QuestionsContext.Provider>,
	});
	act(() => {
		questions.getState().selectAnswer("q", "a", true);
		result.current.submit();
	});
	expect(mockSubmit).toHaveBeenCalledTimes(1);
	act(() => {
		questions.getState().selectAnswer("q", "a", false);
		result.current.submit();
	});
	expect(mockSubmit).toHaveBeenCalledTimes(1);
	expect(questions.getState().focusState).toEqual({ questionId: "q", state: "error" });
});
