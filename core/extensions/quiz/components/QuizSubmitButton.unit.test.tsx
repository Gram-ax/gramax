import type PageDataContext from "@core/Context/PageDataContext";
import { PageDataContextContext } from "@core-ui/ContextServices/PageDataContext";
import { QuestionsContext } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { createQuestionsStore, type StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { QuizSubmitButton } from "./QuizSubmitButton";

const mockCheckAnswers = jest.fn();

jest.mock("@ext/markdown/elements/question/render/logic/QuestionsStore", () => ({
	...jest.requireActual("@ext/markdown/elements/question/render/logic/QuestionsStore"),
	useCheckAnswers: () => mockCheckAnswers,
}));
jest.mock("@ui-kit/Toast", () => ({ toast: jest.fn() }));

const storage = { getQuestion: jest.fn(() => ({})), saveQuestion: jest.fn(), clearQuestions: jest.fn() };

const question = (over: Partial<StoredQuestion>): StoredQuestion => ({
	id: "q",
	order: 1,
	title: "",
	type: "one",
	isRequired: true,
	answers: { a: { id: "a", title: "A", value: false } },
	selectedAnswers: {},
	...over,
});

const city = question({
	id: "city",
	order: 0,
	isRequired: false,
	answers: { msk: { id: "msk", title: "Msk", value: false } },
});

const boss = question({ id: "boss", type: "user", answers: { u: { id: "u", title: "", value: [] } } });

const renderButton = (list: StoredQuestion[], isGuest = false) => {
	const store = createQuestionsStore(Object.fromEntries(list.map((q) => [q.id, q])), storage);
	store.getState().setState({ type: "answering" });
	const pageData = { user: { info: null, isGuest } } as PageDataContext;
	render(
		<PageDataContextContext.Provider value={pageData}>
			<QuestionsContext.Provider value={store}>
				{list.map((q) => (
					<div data-question-id={q.id} key={q.id} />
				))}
				<QuizSubmitButton />
			</QuestionsContext.Provider>
		</PageDataContextContext.Provider>,
	);
	return store;
};

describe("QuizSubmitButton", () => {
	beforeAll(() => {
		global.CSS = { escape: (value: string) => value } as typeof CSS;
	});
	beforeEach(() => jest.clearAllMocks());

	test("a hidden required question does not block the check", () => {
		renderButton([city, question({ id: "later", showIf: ["msk"] })]);
		fireEvent.click(screen.getByRole("button"));
		expect(mockCheckAnswers).toHaveBeenCalledTimes(1);
	});

	test("a visible empty required question blocks the check and scrolls to it", () => {
		const scrollIntoView = jest.fn();
		Element.prototype.scrollIntoView = scrollIntoView;
		renderButton([city, question({ id: "office" })]);

		fireEvent.click(screen.getByRole("button"));

		expect(mockCheckAnswers).not.toHaveBeenCalled();
		expect(scrollIntoView.mock.contexts[0]).toBe(document.querySelector('[data-question-id="office"]'));
	});

	test("an invalid typed value blocks the check and focuses its question", () => {
		Element.prototype.scrollIntoView = jest.fn();
		const age = question({ id: "age", type: "number", isRequired: false });
		const store = renderButton([city, age]);
		act(() => store.getState().setInputInvalid("age", true));

		fireEvent.click(screen.getByRole("button"));
		expect(mockCheckAnswers).not.toHaveBeenCalled();
		expect(store.getState().focusState).toEqual({ questionId: "age", state: "error" });
	});

	test("an invalid value of a hidden question does not block the check", () => {
		const store = renderButton([city, question({ id: "age", type: "number", isRequired: false, showIf: ["msk"] })]);
		act(() => store.getState().setInputInvalid("age", true));

		fireEvent.click(screen.getByRole("button"));
		expect(mockCheckAnswers).toHaveBeenCalledTimes(1);
	});

	test("a required employee question does not block a guest", () => {
		renderButton([boss], true);
		fireEvent.click(screen.getByRole("button"));
		expect(mockCheckAnswers).toHaveBeenCalledTimes(1);
	});

	test("a guest is still held by other required questions, a signed-in user by the employee one", () => {
		Element.prototype.scrollIntoView = jest.fn();
		renderButton([boss, question({ id: "office" })], true);
		fireEvent.click(screen.getByRole("button"));
		renderButton([boss]);
		fireEvent.click(screen.getAllByRole("button")[1]);
		expect(mockCheckAnswers).not.toHaveBeenCalled();
	});
});
