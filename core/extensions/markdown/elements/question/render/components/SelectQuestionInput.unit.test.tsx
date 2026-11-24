import { QuestionsContext } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import {
	createQuestionsStore,
	type SelectedAnswer,
	type StoredQuestion,
} from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { fireEvent, render, screen } from "@testing-library/react";
import { SelectQuestionInput } from "./SelectQuestionInput";

const storage = (stored: SelectedAnswer) => ({
	getQuestion: jest.fn(() => stored),
	saveQuestion: jest.fn(),
	clearQuestions: jest.fn(),
});

const question = (over: Partial<StoredQuestion>): StoredQuestion => ({
	id: "q",
	order: 1,
	title: "",
	type: "select",
	answers: {
		a: { id: "a", title: "Alpha", value: false },
		b: { id: "b", title: "Beta", value: false },
	},
	selectedAnswers: {},
	...over,
});

const renderInput = (over: Partial<StoredQuestion>, stored: SelectedAnswer = {}) => {
	const store = createQuestionsStore({ q: question(over) }, storage(stored));
	store.getState().setState({ type: "answering" });
	render(
		<QuestionsContext.Provider value={store}>
			<SelectQuestionInput questionId="q" />
		</QuestionsContext.Provider>,
	);
	return store;
};

describe("SelectQuestionInput", () => {
	test("single choice shows the selected option in the trigger", () => {
		renderInput({}, { b: true });
		expect(screen.getByRole("combobox").textContent).toContain("Beta");
		expect(screen.getByRole("combobox").textContent).not.toContain("Alpha");
	});

	test("multiple choice shows every selected option as a tag", () => {
		renderInput({ multiple: true }, { a: true, b: true });
		expect(screen.getByText("Alpha")).not.toBeNull();
		expect(screen.getByText("Beta")).not.toBeNull();
	});

	test("lists the correct options once the answers are checked", () => {
		renderInput({ correctAnswers: ["a"] });
		expect(screen.getByText(/Alpha/)).not.toBeNull();
		expect(screen.queryByText(/Beta/)).toBeNull();
	});

	test("lists only the options visible for the chosen parent answer", () => {
		Element.prototype.scrollIntoView = jest.fn();
		Element.prototype.hasPointerCapture = jest.fn(() => false);
		const city: StoredQuestion = {
			id: "city",
			order: 0,
			title: "",
			type: "one",
			answers: {
				msk: { id: "msk", title: "Msk", value: false },
				spb: { id: "spb", title: "Spb", value: false },
			},
			selectedAnswers: {},
		};
		const office = question({
			id: "office",
			answers: {
				o1: { id: "o1", title: "Office 1", value: false, showIf: ["msk"] },
				o2: { id: "o2", title: "Office 2", value: false, showIf: ["msk"] },
				o3: { id: "o3", title: "Office 3", value: false, showIf: ["spb"] },
			},
		});
		const store = createQuestionsStore(
			{ city, office },
			{
				getQuestion: jest.fn((id: string) => (id === "city" ? { msk: true } : {})),
				saveQuestion: jest.fn(),
				clearQuestions: jest.fn(),
			},
		);
		store.getState().setState({ type: "answering" });
		render(
			<QuestionsContext.Provider value={store}>
				<SelectQuestionInput questionId="office" />
			</QuestionsContext.Provider>,
		);

		fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });

		expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Office 1", "Office 2"]);
	});
});
