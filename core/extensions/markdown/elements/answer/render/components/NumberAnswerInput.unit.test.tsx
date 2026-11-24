// biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers
import { QuestionsContext } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { createQuestionsStore, type StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { NumberAnswerInput } from "./NumberAnswerInput";

jest.mock("@ext/localization/locale/translate", () => ({
	__esModule: true,
	default: (key: string, values?: Record<string, string>) => (values ? `${key}:${values.limit}` : key),
}));

const storage = (stored = {}) => ({
	getQuestion: jest.fn(() => stored),
	saveQuestion: jest.fn(),
	clearQuestions: jest.fn(),
});

const question: StoredQuestion = {
	id: "q",
	order: 0,
	title: "Age",
	type: "number",
	min: 18,
	max: 99,
	unit: "лет",
	answers: { v: { id: "v", value: false } },
	selectedAnswers: {},
};

const renderInput = (stored = {}) => {
	const store = createQuestionsStore({ q: question }, storage(stored));
	store.getState().setState({ type: "answering" });
	render(
		<QuestionsContext.Provider value={store}>
			<NumberAnswerInput answerId="v" questionId="q" />
		</QuestionsContext.Provider>,
	);
	return store;
};

const input = () => screen.getByRole("textbox", { name: "Age" });

describe("NumberAnswerInput", () => {
	test("shows the unit and stores a comma decimal as a number", () => {
		const store = renderInput();
		expect(screen.getByText("лет")).toBeTruthy();
		fireEvent.change(input(), { target: { value: "20,5" } });
		expect(store.getState().questions.q.selectedAnswers).toEqual({ v: 20.5 });
		expect(store.getState().invalidInputs).toEqual({});
	});

	test("shows the error only after the reader leaves the field", () => {
		const store = renderInput();
		fireEvent.change(input(), { target: { value: "12а" } });
		expect(screen.queryByText("quiz.number.errors.not-a-number")).toBeNull();
		fireEvent.blur(input());
		expect(screen.getByText("quiz.number.errors.not-a-number")).toBeTruthy();
		expect(store.getState().questions.q.selectedAnswers).toEqual({});
		expect(store.getState().invalidInputs).toEqual({ q: true });
	});

	test("an out-of-range value is not stored and names the limit", () => {
		const store = renderInput();
		fireEvent.change(input(), { target: { value: "150" } });
		fireEvent.blur(input());
		expect(screen.getByText("quiz.number.errors.max:99")).toBeTruthy();
		expect(store.getState().questions.q.selectedAnswers).toEqual({});
		expect(input()).toHaveProperty("value", "150");
	});

	test("restores the stored value and clears it on retake", () => {
		const store = renderInput({ v: 30 });
		expect(input()).toHaveProperty("value", "30");
		act(() => store.getState().resetStore());
		expect(input()).toHaveProperty("value", "");
	});
});
