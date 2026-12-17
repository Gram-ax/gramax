import { allQuestionTypesForm } from "@sb/quizAllTypesFixture";
import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { QuestionCard } from "./QuestionCard";
import { useSurveyDashboard } from "./useSurveyDashboard";

const data = allQuestionTypesForm(60);

const cards = renderHook(() => useSurveyDashboard({ data, version: null, range: {} })).result.current.cards;

const renderCard = (id: string, onToggle = jest.fn()) => {
	const model = cards.find((card) => card.question.id === id);
	render(
		<TooltipProvider>
			<QuestionCard model={model} onToggle={onToggle} />
		</TooltipProvider>,
	);
	return onToggle;
};

describe("QuestionCard", () => {
	it.each(cards.map((card) => [card.question.id, card.question.type]))("renders %s (%s) with its title", (id) => {
		renderCard(id);
		expect(screen.getByText(/^(Ответили|Answered) \d+/)).toBeTruthy();
	});

	it("passes the question and option ids when a bar is clicked", () => {
		const onToggle = renderCard("c1");
		fireEvent.click(screen.getByRole("button", { name: /Раз в неделю/ }));
		expect(onToggle).toHaveBeenCalledWith("c1", "c1-b");
	});

	it("states the condition of a conditional question in words", () => {
		renderCard("c2");
		expect(screen.getByText(/1\. Как вы пользуетесь порталом\? — Раз в неделю \/ Редко/)).toBeTruthy();
	});

	it("shows no condition line for an unconditional question", () => {
		renderCard("c1");
		expect(screen.queryByText(/Показывается, если|Shown if/)).toBeNull();
	});
});
