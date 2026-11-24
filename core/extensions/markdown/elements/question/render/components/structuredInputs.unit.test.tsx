// biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers
import { RatingAnswerInput, RatingIcons } from "@ext/markdown/elements/answer/render/components/RatingAnswerInput";
import { ScaleAnswerInput } from "@ext/markdown/elements/answer/render/components/ScaleAnswerInput";
import { QuestionsContext } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { createQuestionsStore, type StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MatrixQuestionInput } from "./MatrixQuestionInput";
import { RankingQuestionInput } from "./RankingQuestionInput";
import { TextFieldsInput } from "./TextFieldsInput";

jest.mock("@ext/localization/locale/translate", () => ({ __esModule: true, default: (key: string) => key }));

const storage = { getQuestion: jest.fn(() => ({})), saveQuestion: jest.fn(), clearQuestions: jest.fn() };

const renderWith = (question: StoredQuestion, input: ReactNode) => {
	const store = createQuestionsStore({ [question.id]: question }, storage);
	store.getState().setState({ type: "answering" });
	render(<QuestionsContext.Provider value={store}>{input}</QuestionsContext.Provider>);
	return () => store.getState().questions[question.id].selectedAnswers;
};

const base = { order: 0, selectedAnswers: {} };

describe("ScaleAnswerInput", () => {
	test("selects a value and clears it on a second press", () => {
		const selected = renderWith(
			{
				...base,
				id: "nps",
				title: "NPS",
				type: "scale",
				min: 0,
				max: 10,
				answers: { v: { id: "v", value: false } },
			},
			<ScaleAnswerInput answerId="v" questionId="nps" />,
		);
		expect(screen.getAllByRole("radio")).toHaveLength(11);
		fireEvent.click(screen.getByRole("radio", { name: "9" }));
		expect(selected()).toEqual({ v: 9 });
		fireEvent.click(screen.getByRole("radio", { name: "9" }));
		expect(selected()).toEqual({});
	});
});

describe("RankingQuestionInput", () => {
	const question: StoredQuestion = {
		...base,
		id: "topics",
		title: "Topics",
		type: "ranking",
		answers: {
			credit: { id: "credit", title: "Credit", value: false },
			compliance: { id: "compliance", title: "Compliance", value: false },
		},
	};

	test("the shown order is the answer from the start", () => {
		const selected = renderWith(question, <RankingQuestionInput questionId="topics" />);
		expect(selected()).toEqual({ credit: 1, compliance: 2 });
	});

	test("Alt+Up and Alt+Down move an option", () => {
		const selected = renderWith(question, <RankingQuestionInput questionId="topics" />);
		fireEvent.keyDown(screen.getByRole("listitem", { name: "1. Credit" }), { key: "ArrowDown", altKey: true });
		expect(selected()).toEqual({ compliance: 1, credit: 2 });
		fireEvent.keyDown(screen.getByRole("listitem", { name: "2. Credit" }), { key: "ArrowUp", altKey: true });
		expect(selected()).toEqual({ credit: 1, compliance: 2 });
	});
});

describe("MatrixQuestionInput", () => {
	test("keeps one column per row", () => {
		const selected = renderWith(
			{
				...base,
				id: "grid",
				title: "Grid",
				type: "matrix",
				columns: [
					{ id: "no", title: "No" },
					{ id: "yes", title: "Yes" },
				],
				answers: {
					r1: { id: "r1", title: "Clear", value: false },
					r2: { id: "r2", title: "Useful", value: false },
				},
			},
			<MatrixQuestionInput questionId="grid" />,
		);
		fireEvent.click(screen.getAllByRole("radio", { name: "Clear: Yes" })[0]);
		fireEvent.click(screen.getAllByRole("radio", { name: "Useful: No" })[0]);
		fireEvent.click(screen.getAllByRole("radio", { name: "Clear: No" })[0]);
		expect(selected()).toEqual({ r1: "no", r2: "no" });
	});
});

describe("TextFieldsInput", () => {
	const question: StoredQuestion = {
		...base,
		id: "contacts",
		title: "Contacts",
		type: "text",
		isRequired: true,
		answers: {
			name: { id: "name", value: false, label: "Name", width: "1/2" },
			email: { id: "email", value: false, label: "Email", width: "1/2", format: "email", required: false },
		},
	};

	test("labels each field and marks only the required one", () => {
		renderWith(question, <TextFieldsInput questionId="contacts" />);
		expect(screen.getByLabelText(/Name/)).toHaveProperty("required", false);
		expect(screen.getByLabelText(/Name/).getAttribute("aria-required")).toBe("true");
		expect(screen.getByLabelText("Email").getAttribute("aria-required")).toBe("false");
	});

	test("shows a format error after the reader leaves the field", () => {
		renderWith(question, <TextFieldsInput questionId="contacts" />);
		const email = screen.getByLabelText("Email");
		fireEvent.change(email, { target: { value: "name@" } });
		expect(screen.queryByText("quiz.field.errors.email")).toBeNull();
		fireEvent.blur(email);
		expect(screen.getByText("quiz.field.errors.email")).toBeTruthy();
	});
});

describe("ranking with a condition on an option", () => {
	test("a newly shown option joins the end of the reader's order", () => {
		const store = createQuestionsStore(
			{
				city: {
					...base,
					id: "city",
					title: "City",
					type: "one",
					answers: {
						msk: { id: "msk", title: "Msk", value: false },
						spb: { id: "spb", title: "Spb", value: false },
					},
				},
				rank: {
					...base,
					order: 1,
					id: "rank",
					title: "Rank",
					type: "ranking",
					answers: {
						metro: { id: "metro", title: "Metro", value: false, showIf: ["msk"] },
						bus: { id: "bus", title: "Bus", value: false },
						car: { id: "car", title: "Car", value: false },
					},
				},
			},
			storage,
		);
		store.getState().setState({ type: "answering" });
		store.getState().replaceSelectedAnswers("rank", { car: 1, bus: 2 });
		store.getState().selectAnswer("city", "msk", true);
		expect(store.getState().questions.rank.selectedAnswers).toEqual({ car: 1, bus: 2, metro: 3 });
		store.getState().selectAnswer("city", "spb", true);
		expect(store.getState().questions.rank.selectedAnswers).toEqual({ car: 1, bus: 2 });
	});
});

describe("behaviour settings in the reader", () => {
	test("a matrix with several choices keeps a list per row and offers not applicable", () => {
		const selected = renderWith(
			{
				...base,
				id: "grid",
				title: "Grid",
				type: "matrix",
				multiple: true,
				notApplicable: true,
				columns: [
					{ id: "x", title: "X" },
					{ id: "y", title: "Y" },
				],
				answers: { r: { id: "r", title: "Row", value: false } },
			},
			<MatrixQuestionInput questionId="grid" />,
		);
		fireEvent.click(screen.getAllByRole("checkbox", { name: "Row: X" })[0]);
		fireEvent.click(screen.getAllByRole("checkbox", { name: "Row: Y" })[0]);
		expect(selected()).toEqual({ r: ["x", "y"] });
		expect(screen.getAllByRole("checkbox", { name: "Row: quiz.matrix.not-applicable" }).length).toBeGreaterThan(0);
	});

	test("ranking two of three counts only the first two of the list", () => {
		const selected = renderWith(
			{
				...base,
				id: "top",
				title: "Top",
				type: "ranking",
				rankCount: 2,
				answers: {
					a: { id: "a", title: "A", value: false },
					b: { id: "b", title: "B", value: false },
					c: { id: "c", title: "C", value: false },
				},
			},
			<RankingQuestionInput questionId="top" />,
		);
		expect(selected()).toEqual({ a: 1, b: 2 });
		fireEvent.keyDown(screen.getByRole("listitem", { name: "C" }), { key: "ArrowUp", altKey: true });
		expect(selected()).toEqual({ a: 1, c: 2 });
	});

	test("a half-step rating takes the left half of an icon as a half", () => {
		const selected = renderWith(
			{
				...base,
				id: "rate",
				title: "Rate",
				type: "rating",
				step: 0.5,
				answers: { v: { id: "v", value: false } },
			},
			<RatingAnswerInput answerId="v" questionId="rate" />,
		);
		const third = screen.getByRole("slider").querySelectorAll("button")[2];
		third.getBoundingClientRect = () => ({ left: 0, width: 20 }) as DOMRect;
		fireEvent.click(third, { clientX: 5 });
		expect(selected()).toEqual({ v: 2.5 });
		fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowRight" });
		expect(selected()).toEqual({ v: 3 });
	});
});

test("a rating fills its icons", () => {
	const filledIcon = (icon: string) => {
		const { container, unmount } = render(
			<QuestionsContext.Provider
				value={(() => {
					const store = createQuestionsStore(
						{
							r: {
								...base,
								id: "r",
								title: "R",
								type: "rating",
								icon,
								answers: { v: { id: "v", value: false } },
							},
						},
						storage,
					);
					store.getState().setState({ type: "answering" });
					store.getState().replaceSelectedAnswers("r", { v: 1 });
					return store;
				})()}
			>
				<RatingAnswerInput answerId="v" questionId="r" />
			</QuestionsContext.Provider>,
		);
		const className = container.querySelector("span.overflow-hidden svg")?.getAttribute("class") ?? "";
		unmount();
		return className;
	};
	expect(filledIcon("star")).toContain("fill-current");
	expect(filledIcon("flame")).toContain("fill-current");
});

test("a half value fills half of the next icon", () => {
	const { container } = render(<RatingIcons label="Rate" max={5} step={0.5} value={3.5} />);
	const fills = [...container.querySelectorAll<HTMLElement>("span.overflow-hidden")].map((span) => span.style.width);
	expect(fills).toEqual(["100%", "100%", "100%", "50%"]);
});
