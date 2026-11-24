import DateUtils from "@core-ui/utils/dateUtils";
import { QuestionsContext } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { createQuestionsStore, type StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { toIsoDate, toIsoDateRange } from "@ext/quiz/logic/isoDate";
import { fireEvent, render, screen } from "@testing-library/react";
import { DateAnswerInput, pickRangeDay } from "./DateAnswerInput";

const storage = (stored = {}) => ({
	getQuestion: jest.fn(() => stored),
	saveQuestion: jest.fn(),
	clearQuestions: jest.fn(),
});

const question: StoredQuestion = {
	id: "q",
	order: 0,
	title: "",
	type: "date",
	answers: { d: { id: "d", value: "" } },
	selectedAnswers: {},
};

const renderInput = (stored = {}) => {
	const store = createQuestionsStore({ q: question }, storage(stored));
	store.getState().applyDateDefaults(toIsoDate(new Date()));
	store.getState().setState({ type: "answering" });
	render(
		<QuestionsContext.Provider value={store}>
			<DateAnswerInput answerId="d" questionId="q" />
		</QuestionsContext.Provider>,
	);
	return store;
};

describe("DateAnswerInput", () => {
	test("starts with today", () => {
		renderInput();
		expect(screen.getByRole("button").textContent).toContain(DateUtils.formatDate(new Date()));
		expect(document.querySelector("[data-calendar-scroll-scroller]")).toBeNull();
	});

	test("opens the scrollable calendar", () => {
		renderInput();
		fireEvent.click(screen.getByRole("button"));
		expect(document.querySelector("[data-calendar-scroll-scroller]")).not.toBeNull();
	});

	test("treats a malformed stored value as empty", () => {
		renderInput({ d: "not-a-date" });
		expect(screen.getByRole("button").textContent).not.toContain("Invalid Date");
	});

	test("clicking the selected day keeps it", () => {
		const store = renderInput();
		fireEvent.click(screen.getByRole("button"));
		const selectedDay = document.querySelector<HTMLElement>('[aria-selected="true"] button');
		fireEvent.click(selectedDay);
		expect(store.getState().questions.q.selectedAnswers).toEqual({ d: toIsoDate(new Date()) });
	});
});

const dayOfThisMonth = (day: number) => {
	const date = new Date();
	return new Date(date.getFullYear(), date.getMonth(), day);
};

const clickDay = (date: Date) =>
	fireEvent.click(document.querySelector<HTMLElement>(`[data-day="${toIsoDate(date)}"] button`));

describe("pickRangeDay", () => {
	const d10 = dayOfThisMonth(10);
	const d12 = dayOfThisMonth(12);

	test("the first day only starts the range", () => {
		expect(pickRangeDay(undefined, d10)).toEqual({ from: d10 });
	});

	test("the second day completes it in order", () => {
		expect(pickRangeDay({ from: d10 }, d12)).toEqual({ from: d10, to: d12 });
		expect(pickRangeDay({ from: d12 }, d10)).toEqual({ from: d10, to: d12 });
	});

	test("the same day twice is a one-day range", () => {
		expect(pickRangeDay({ from: d10 }, d10)).toEqual({ from: d10, to: d10 });
	});

	test("a day after a complete range starts a new one", () => {
		expect(pickRangeDay({ from: d10, to: d12 }, d12)).toEqual({ from: d12 });
	});
});

describe("DateAnswerInput with a period", () => {
	const renderRange = () => {
		const store = createQuestionsStore({ q: { ...question, range: true } }, storage());
		store.getState().setState({ type: "answering" });
		render(
			<QuestionsContext.Provider value={store}>
				<DateAnswerInput answerId="d" questionId="q" />
			</QuestionsContext.Provider>,
		);
		return store;
	};

	test("one click leaves the period unanswered and shows only its start", () => {
		const store = renderRange();
		fireEvent.click(screen.getByRole("button"));

		clickDay(dayOfThisMonth(10));

		expect(store.getState().questions.q.selectedAnswers).toEqual({});
		expect(screen.getAllByRole("button")[0].textContent).toContain(
			`${DateUtils.formatDate(dayOfThisMonth(10))} — …`,
		);
	});

	test("the second click saves the period", () => {
		const store = renderRange();
		fireEvent.click(screen.getByRole("button"));

		clickDay(dayOfThisMonth(10));
		clickDay(dayOfThisMonth(12));

		expect(store.getState().questions.q.selectedAnswers).toEqual({
			d: toIsoDateRange(dayOfThisMonth(10), dayOfThisMonth(12)),
		});
	});
});
