// biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers
import type { QuizTestData } from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { QuestionsList } from "./QuestionsList";

jest.mock("@ext/localization/locale/translate", () => ({
	__esModule: true,
	default: (key: string) => key,
	pluralize: (count: number, forms: { one: string }) => `${count} ${forms.one}`,
}));

const cityQuestion = {
	id: "q-city",
	title: "City",
	type: "one" as const,
	answers: [
		{ id: "a-msk", title: "Moscow", correct: true },
		{ id: "a-spb", title: "Petersburg", correct: false },
	],
};

describe("QuestionsList conditional questions", () => {
	it("marks a question whose condition option was not selected as not shown, without its options", () => {
		const data: QuizTestData = {
			questions: [
				cityQuestion,
				{
					id: "q-metro",
					title: "Metro line",
					type: "one",
					showIf: ["a-spb"],
					answers: [{ id: "a-red", title: "Red line", correct: true }],
				},
			],
			answers: [{ questionId: "q-city", answersIds: { "a-msk": true } }],
		};

		render(<QuestionsList data={data} scored />);

		expect(screen.getByText("Metro line")).toBeTruthy();
		expect(screen.getByText("enterprise.admin.quiz.test-info.hidden")).toBeTruthy();
		expect(screen.queryByText("Red line")).toBeNull();
	});

	it("numbers the shown questions in a row, skipping hidden ones", () => {
		const data: QuizTestData = {
			questions: [
				cityQuestion,
				{
					id: "q-metro",
					title: "Metro line",
					type: "one",
					showIf: ["a-spb"],
					answers: [{ id: "a-red", title: "Red line", correct: true }],
				},
				{ id: "q-pass", title: "Pass", type: "one", answers: [{ id: "a-yes", title: "Yes", correct: true }] },
			],
			answers: [{ questionId: "q-city", answersIds: { "a-msk": true } }],
		};

		render(<QuestionsList data={data} scored />);

		expect(screen.getByText("1")).toBeTruthy();
		expect(screen.getByText("2")).toBeTruthy();
		expect(screen.queryByText("3")).toBeNull();
	});

	it("shows a visible unanswered question only as having no answer", () => {
		const data: QuizTestData = {
			questions: [
				cityQuestion,
				{
					id: "q-metro",
					title: "Metro line",
					type: "one",
					showIf: ["a-msk"],
					answers: [{ id: "a-red", title: "Red line", correct: true }],
				},
			],
			answers: [{ questionId: "q-city", answersIds: { "a-msk": true } }],
		};

		render(<QuestionsList data={data} scored />);

		expect(screen.getByText("Metro line")).toBeTruthy();
		expect(screen.queryByText("Red line")).toBeNull();
		expect(screen.getAllByText(/enterprise.admin.quiz.test-info.no-answer/).length).toBeGreaterThan(0);
	});

	it("hides options with an unmet condition in a visible question", () => {
		const data: QuizTestData = {
			questions: [
				cityQuestion,
				{
					id: "q-metro",
					title: "Metro line",
					type: "one",
					answers: [
						{ id: "a-red", title: "Red line", correct: true, showIf: ["a-msk"] },
						{ id: "a-blue", title: "Blue line", correct: false, showIf: ["a-spb"] },
					],
				},
			],
			answers: [
				{ questionId: "q-city", answersIds: { "a-msk": true } },
				{ questionId: "q-metro", answersIds: { "a-red": true } },
			],
		};

		render(<QuestionsList data={data} scored />);

		expect(screen.getByText("Red line")).toBeTruthy();
		expect(screen.queryByText("Blue line")).toBeNull();
	});

	it("marks a blocked question as not shown", () => {
		const data: QuizTestData = {
			questions: [
				cityQuestion,
				{
					id: "q-metro",
					title: "Metro line",
					type: "one",
					answers: [{ id: "a-red", title: "Red line", correct: true, showIf: ["a-msk"] }],
				},
			],
			answers: [],
		};

		render(<QuestionsList data={data} scored />);

		expect(screen.getByText("enterprise.admin.quiz.test-info.hidden")).toBeTruthy();
		expect(screen.queryByText("Red line")).toBeNull();
	});

	it("keeps all questions visible for a test version without showIf", () => {
		const data: QuizTestData = {
			questions: [
				cityQuestion,
				{
					id: "q-metro",
					title: "Metro line",
					type: "one",
					answers: [{ id: "a-red", title: "Red line", correct: true }],
				},
			],
			answers: [
				{ questionId: "q-city", answersIds: { "a-msk": true } },
				{ questionId: "q-metro", answersIds: { "a-red": true } },
			],
		};

		render(<QuestionsList data={data} scored />);

		expect(screen.getByText("Moscow")).toBeTruthy();
		expect(screen.getByText("Petersburg")).toBeTruthy();
		expect(screen.getByText("Red line")).toBeTruthy();
	});

	it("counts the percentage over answerable questions only", () => {
		const data: QuizTestData = {
			questions: [
				cityQuestion,
				{
					id: "q-metro",
					title: "Metro line",
					type: "one",
					showIf: ["a-spb"],
					answers: [{ id: "a-red", title: "Red line", correct: true }],
				},
			],
			answers: [{ questionId: "q-city", answersIds: { "a-msk": true } }],
		};

		render(<QuestionsList data={data} scored />);

		expect(screen.getByText("1 enterprise.admin.quiz.test-info.of 1")).toBeTruthy();
		expect(screen.getByText(/\(100%\)/)).toBeTruthy();
	});

	it("does not require a hidden correct option to count a question as correct", () => {
		const data: QuizTestData = {
			questions: [
				cityQuestion,
				{
					id: "q-metro",
					title: "Metro lines",
					type: "many",
					answers: [
						{ id: "a-red", title: "Red line", correct: true, showIf: ["a-msk"] },
						{ id: "a-blue", title: "Blue line", correct: true, showIf: ["a-spb"] },
					],
				},
			],
			answers: [
				{ questionId: "q-city", answersIds: { "a-spb": true } },
				{ questionId: "q-metro", answersIds: { "a-blue": true } },
			],
		};

		render(<QuestionsList data={data} scored />);

		expect(screen.queryByText("Red line")).toBeNull();
		expect(screen.getByText("1 enterprise.admin.quiz.test-info.of 2")).toBeTruthy();
		expect(screen.getByText(/\(50%\)/)).toBeTruthy();
	});

	it("shows each selected employee with name and email", () => {
		const data: QuizTestData = {
			questions: [
				{
					id: "q-manager",
					title: "Approver",
					type: "user",
					answers: [{ id: "a-users", title: "", correct: null }],
				},
			],
			answers: [
				{
					questionId: "q-manager",
					answersIds: {
						"a-users": [
							{ name: "Editor", email: "editor@test.com" },
							{ name: "Petrov", email: "petrov@test.com" },
						],
					},
				},
			],
		};

		render(
			<TooltipProvider>
				<QuestionsList data={data} scored={false} />
			</TooltipProvider>,
		);

		expect(screen.getByText("Editor")).toBeTruthy();
		expect(screen.getByText("editor@test.com")).toBeTruthy();
		expect(screen.getByText("Petrov")).toBeTruthy();
		expect(screen.queryByText("Editor <editor@test.com>")).toBeNull();
	});

	it("shows a number with its unit and the correct value under a wrong answer", () => {
		const data: QuizTestData = {
			questions: [
				{
					id: "q-probation",
					title: "Probation",
					type: "number",
					unit: "days",
					correctValue: 90,
					answers: [{ id: "a-value", title: "", correct: null }],
				},
			],
			answers: [{ questionId: "q-probation", answersIds: { "a-value": 60 } }],
		};

		render(<QuestionsList data={data} scored />);

		expect(screen.getByText("60 days")).toBeTruthy();
		expect(screen.getByText(/90 days/)).toBeTruthy();
	});
});

describe("QuestionsList survey summary", () => {
	it("counts answered and not shown questions without a pass verdict", () => {
		const data: QuizTestData = {
			questions: [
				cityQuestion,
				{
					id: "q-metro",
					title: "Metro line",
					type: "one",
					showIf: ["a-spb"],
					answers: [{ id: "a-red", title: "Red line", correct: null }],
				},
			],
			answers: [{ questionId: "q-city", answersIds: { "a-msk": true } }],
		};
		render(<QuestionsList data={data} passed={null} scored={false} />);
		expect(screen.getByText("1 enterprise.admin.quiz.test-info.of 1")).toBeTruthy();
		expect(screen.getByText(/not-shown.one/)).toBeTruthy();
	});

	it("shows the pass verdict for a test", () => {
		const data: QuizTestData = {
			questions: [cityQuestion],
			answers: [{ questionId: "q-city", answersIds: { "a-msk": true } }],
		};
		render(<QuestionsList data={data} passed scored />);
		expect(screen.getByText("enterprise.admin.quiz.test-info.passed")).toBeTruthy();
	});
});

describe("QuestionsList unanswered and flagged questions", () => {
	it("shows only the no-answer note for an unanswered question, without its options", () => {
		const data: QuizTestData = { questions: [cityQuestion], answers: [] };
		render(<QuestionsList data={data} scored />);
		expect(screen.getByText(/enterprise.admin.quiz.test-info.no-answer/)).toBeTruthy();
		expect(screen.queryByText("Moscow")).toBeNull();
	});

	it("notes a question flagged as probably mis-keyed only when the ids are passed", () => {
		const data: QuizTestData = {
			questions: [cityQuestion],
			answers: [{ questionId: "q-city", answersIds: { "a-spb": true } }],
		};
		const { unmount } = render(<QuestionsList data={data} flaggedQuestionIds={new Set(["q-city"])} scored />);
		expect(screen.getByText("enterprise.admin.quiz.test-info.flagged-key")).toBeTruthy();
		unmount();
		render(<QuestionsList data={data} scored />);
		expect(screen.queryByText("enterprise.admin.quiz.test-info.flagged-key")).toBeNull();
	});
});
