import type PageDataContext from "@core/Context/PageDataContext";
import { PageDataContextContext } from "@core-ui/ContextServices/PageDataContext";
import { Answer } from "@ext/markdown/elements/answer/render/components/Answer";
import { QuestionsContext } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { createQuestionsStore, type StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { act, render, screen } from "@testing-library/react";
import { Question } from "./Question";

jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => ({ isDocportal: true }) }));
jest.mock("@ext/quiz/components/QuizArticleBottom", () => ({
	QuizArticleBottom: () => <div data-testid="bottom" />,
}));

const storage = { getQuestion: jest.fn(() => ({})), saveQuestion: jest.fn(), clearQuestions: jest.fn() };

const city: StoredQuestion = {
	id: "city",
	order: 0,
	title: "Город",
	type: "one",
	answers: {
		msk: { id: "msk", title: "Москва", value: false },
		spb: { id: "spb", title: "Питер", value: false },
	},
	selectedAnswers: {},
};

const office: StoredQuestion = {
	id: "office",
	order: 1,
	title: "Офис",
	type: "one",
	answers: { o1: { id: "o1", title: "Офис 1", value: false, showIf: ["msk"] } },
	selectedAnswers: {},
};

const hidden: StoredQuestion = { ...office, id: "later", title: "Скрытый", showIf: ["msk"], answers: {} };

const renderQuestion = (list: StoredQuestion[], id: string, storeList = list, isGuest = false) => {
	const store = createQuestionsStore(Object.fromEntries(storeList.map((q) => [q.id, q])), storage);
	store.getState().setState({ type: "answering" });
	const question = list.find((q) => q.id === id);
	const pageData = { user: { info: null, isGuest } } as PageDataContext;
	render(
		<PageDataContextContext.Provider value={pageData}>
			<QuestionsContext.Provider value={store}>
				<Question id={id} required={question.isRequired} type={question.type}>
					<p>{question.title}</p>
					{Object.values(question.answers).map((answer) => (
						<Answer answerId={answer.id} key={answer.id} questionId={id} type="radio">
							<p>{answer.title}</p>
						</Answer>
					))}
				</Question>
			</QuestionsContext.Provider>
		</PageDataContextContext.Provider>,
	);
	return store;
};

describe("Question", () => {
	test("hidden question renders no title", () => {
		renderQuestion([city, hidden], "later");
		expect(screen.queryByText("Скрытый")).toBeNull();
	});

	test("hidden last question still renders the article bottom", () => {
		renderQuestion([city, hidden], "later");
		expect(screen.getByTestId("bottom")).not.toBeNull();
	});

	test("a question waiting for its parent answer is not shown at all", () => {
		renderQuestion([city, office], "office");
		expect(screen.queryByText("Офис")).toBeNull();
		expect(screen.queryByText("Офис 1")).toBeNull();
	});

	test("a question the store does not know renders with all its options", () => {
		renderQuestion([city, office], "office", []);
		expect(screen.getByText("Офис")).not.toBeNull();
		expect(screen.getByText("Офис 1")).not.toBeNull();
	});

	test("question shows its option once the parent answer is chosen", () => {
		const store = renderQuestion([city, office], "office");
		act(() => store.getState().selectAnswer("city", "msk", true));
		expect(screen.getByText("Офис 1")).not.toBeNull();
	});

	test("a guest sees no required mark on the employee question", () => {
		const boss: StoredQuestion = { ...city, id: "boss", type: "user", isRequired: true, answers: {} };
		renderQuestion([boss], "boss", [boss], true);
		expect(document.querySelector('[data-required="true"]')).toBeNull();
	});

	test("a signed-in reader sees the required mark on the employee question", () => {
		const boss: StoredQuestion = { ...city, id: "boss", type: "user", isRequired: true, answers: {} };
		renderQuestion([boss], "boss");
		expect(document.querySelector('[data-required="true"]')).not.toBeNull();
	});

	test("question marks itself with data-question-id", () => {
		renderQuestion([city], "city");
		expect(document.querySelector('[data-question-id="city"]')).not.toBeNull();
	});
});
