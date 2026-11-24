import { QuestionsContext } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { createQuestionsStore, type StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { QuizFormFooter } from "./QuizFormFooter";

const mockArticleProps = { quiz: { canRetake: true } as { canRetake?: boolean } };
const mockCheckAnswers = jest.fn();

jest.mock("@core-ui/ContextServices/ArticleProps", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		get value() {
			return mockArticleProps;
		},
	},
}));
jest.mock("@ext/markdown/elements/question/render/logic/QuestionsStore", () => ({
	...jest.requireActual("@ext/markdown/elements/question/render/logic/QuestionsStore"),
	useCheckAnswers: () => mockCheckAnswers,
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string, values?: Record<string, string | number>) =>
		values ? `${key} ${Object.values(values).join("/")}` : key,
	getCurrentLanguage: () => "ru",
}));
jest.mock("@ui-kit/Toast", () => ({ toast: jest.fn() }));
jest.mock("@ext/quiz/hooks/useIsGuest", () => ({ useIsGuest: () => false }));

const storage = { getQuestion: jest.fn(() => ({})), saveQuestion: jest.fn(), clearQuestions: jest.fn() };

const question = (id: string, order: number): StoredQuestion => ({
	id,
	order,
	title: id,
	type: "one",
	isRequired: false,
	answers: { [`${id}-a`]: { id: `${id}-a`, title: "A", value: false } },
	selectedAnswers: {},
});

const questions = [question("q1", 0), question("q2", 1), question("q3", 2), question("q4", 3), question("q5", 4)];

const renderFooter = () => {
	const store = createQuestionsStore(Object.fromEntries(questions.map((q) => [q.id, q])), storage);
	store.getState().setState({ type: "answering" });
	render(
		<QuestionsContext.Provider value={store}>
			<QuizFormFooter />
		</QuestionsContext.Provider>,
	);
	return store;
};

const finishTest = (store: ReturnType<typeof renderFooter>, correct: boolean[], passed: boolean | null) =>
	act(() => {
		store
			.getState()
			.setIsCorrectedQuestions(correct.map((isCorrect, index) => ({ questionId: `q${index + 1}`, isCorrect })));
		store.getState().setState({ type: "finished", passed, countOfCorrectAnswers: correct.filter(Boolean).length });
	});

describe("QuizFormFooter", () => {
	beforeAll(() => {
		global.ResizeObserver = class {
			observe() {}
			disconnect() {}
		} as unknown as typeof ResizeObserver;
	});
	beforeEach(() => {
		jest.clearAllMocks();
		mockArticleProps.quiz.canRetake = true;
	});

	test("offers to send the answers once every required question is answered", () => {
		renderFooter();
		expect(screen.getByText("quiz.footer.ready.title")).toBeTruthy();
		expect(screen.getByRole("button", { name: "quiz.footer.send" })).toBeTruthy();
	});

	test("counts the required questions left before sending", () => {
		questions[1].isRequired = true;
		questions[2].isRequired = true;
		try {
			renderFooter();
			expect(screen.getByText("quiz.footer.unanswered.title")).toBeTruthy();
			expect(screen.getByText("quiz.footer.unanswered.few 2")).toBeTruthy();
		} finally {
			questions[1].isRequired = false;
			questions[2].isRequired = false;
		}
	});

	test("shows a blocked sending state while the answers are on their way", () => {
		const store = renderFooter();
		act(() => store.getState().setState({ type: "checking" }));

		const sending = screen.getByRole("button", { name: /quiz.footer.sending-button/ }) as HTMLButtonElement;
		expect(sending.disabled).toBe(true);
		expect(screen.queryByRole("button", { name: "quiz.footer.send" })).toBeNull();
	});

	test("confirms a sent survey and offers to start over", () => {
		const store = renderFooter();
		act(() => store.getState().setState({ type: "finished", passed: null, sentAt: Date.UTC(2026, 9, 14, 12, 42) }));

		expect(screen.getByText("quiz.footer.sent")).toBeTruthy();
		expect(screen.getByText(/^quiz.footer.sent-at /)).toBeTruthy();
		expect(screen.getByRole("button", { name: "quiz.footer.retake" })).toBeTruthy();
	});

	test("shows a test result in percent and points", () => {
		const store = renderFooter();
		finishTest(store, [true, true, true, true, false], false);

		expect(screen.getByText("80%")).toBeTruthy();
		expect(screen.getByText("quiz.footer.failed · quiz.footer.score 4/5")).toBeTruthy();
		expect(screen.getByText("quiz.footer.mistakes.one 1")).toBeTruthy();
	});

	test("hides the restart when the article does not allow it", () => {
		mockArticleProps.quiz.canRetake = false;
		const store = renderFooter();
		finishTest(store, [true, false, true, false, true], true);

		expect(screen.queryByRole("button", { name: "quiz.footer.retake" })).toBeNull();
	});

	test("start over clears the answers, the result and the inline feedback", () => {
		const store = renderFooter();
		act(() => store.getState().selectAnswer("q1", "q1-a", true));
		finishTest(store, [true, false, true, true, true], true);

		fireEvent.click(screen.getByRole("button", { name: "quiz.footer.retake" }));

		const state = store.getState();
		expect(state.state).toEqual({ type: "answering", passed: false, countOfCorrectAnswers: undefined });
		expect(Object.values(state.questions).every((q) => q.isCorrected === undefined)).toBe(true);
		expect(state.questions.q1.selectedAnswers).toEqual({});
		expect(screen.getByRole("button", { name: "quiz.footer.send" })).toBeTruthy();
	});

	test("a failed send keeps the answers and lets the reader edit or retry", () => {
		const store = renderFooter();
		act(() => store.getState().selectAnswer("q1", "q1-a", true));
		act(() => store.getState().setState({ type: "error" }));

		expect(screen.getByText("quiz.footer.error-title")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "quiz.footer.retry" }));
		expect(mockCheckAnswers).toHaveBeenCalledTimes(1);

		fireEvent.click(screen.getByRole("button", { name: "quiz.footer.continue-editing" }));
		expect(store.getState().state.type).toBe("answering");
		expect(store.getState().questions.q1.selectedAnswers).toEqual({ "q1-a": true });
	});
});
