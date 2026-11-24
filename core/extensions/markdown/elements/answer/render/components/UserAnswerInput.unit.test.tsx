import type PageDataContext from "@core/Context/PageDataContext";
import { PageDataContextContext } from "@core-ui/ContextServices/PageDataContext";
import t from "@ext/localization/locale/translate";
import { QuestionsContext } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { createQuestionsStore, type StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { fireEvent, render, screen } from "@testing-library/react";
import { UserAnswerInput } from "./UserAnswerInput";

const mockSearchUsers = jest.fn(async () => []);

jest.mock("@ext/quiz/hooks/useQuizUserSearch", () => ({ useQuizUserSearch: () => mockSearchUsers }));

const storage = { getQuestion: jest.fn(() => ({})), saveQuestion: jest.fn(), clearQuestions: jest.fn() };

const question: StoredQuestion = {
	id: "q",
	order: 0,
	title: "",
	type: "user",
	answers: { u: { id: "u", value: [] } },
	selectedAnswers: {},
};

const renderInput = (isGuest: boolean) => {
	const store = createQuestionsStore({ q: question }, storage);
	store.getState().setState({ type: "answering" });
	render(
		<PageDataContextContext.Provider value={{ user: { info: null, isGuest } } as PageDataContext}>
			<QuestionsContext.Provider value={store}>
				<UserAnswerInput answerId="u" questionId="q" />
			</QuestionsContext.Provider>
		</PageDataContextContext.Provider>,
	);
};

describe("UserAnswerInput", () => {
	test("a guest gets a disabled input with a hint and no search", () => {
		renderInput(true);
		const trigger = screen.getByRole("combobox");
		fireEvent.click(trigger);
		expect(trigger).toHaveProperty("disabled", true);
		expect(screen.getByText(t("quiz.user.signed-in-only"))).not.toBeNull();
		expect(mockSearchUsers).not.toHaveBeenCalled();
	});

	test("a signed-in user gets an enabled input without the hint", () => {
		renderInput(false);
		expect(screen.getByRole("combobox")).toHaveProperty("disabled", false);
		expect(screen.queryByText(t("quiz.user.signed-in-only"))).toBeNull();
	});
});
