// biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { QuizFormSummary } from "../types/QuizComponentTypes";
import { flattenForms } from "./formRows";
import { QuizFormsTable } from "./QuizFormsTable";

jest.mock("@ext/localization/locale/translate", () => ({
	__esModule: true,
	default: (key: string) => key,
	getCurrentLanguage: () => "ru",
}));

const form: QuizFormSummary = {
	articleId: 7,
	title: "Охрана труда",
	catalogName: null,
	articlePath: null,
	mode: "test",
	questionsCount: 5,
	answers: 10,
	participants: 4,
	lastAnswerAt: "2026-10-20T10:00:00Z",
	passRate: 0.5,
	avgScore: 0.75,
	versions: [
		{
			hash: "h1",
			firstAnswerAt: "2026-09-01T10:00:00Z",
			latestAt: "2026-10-20T10:00:00Z",
			technicalVersions: 3,
			questionsCount: 5,
			answers: 10,
			participants: 4,
			passRate: 0.5,
			avgScore: 0.75,
			lastAnswerAt: "2026-10-20T10:00:00Z",
		},
	],
};

const olderVersion = {
	...form.versions[0],
	hash: "h0",
	firstAnswerAt: "2026-08-01T10:00:00Z",
	latestAt: "2026-08-20T10:00:00Z",
	technicalVersions: 1,
};

const singleVersionForm: QuizFormSummary = { ...form, articleId: 8, title: "Один" };
const multiVersionForm: QuizFormSummary = { ...form, versions: [olderVersion, ...form.versions] };

const renderTable = (expanded: boolean, source: QuizFormSummary = multiVersionForm) => {
	const onOpen = jest.fn();
	const onToggle = jest.fn();
	render(
		<TooltipProvider>
			<QuizFormsTable
				onOpen={onOpen}
				onToggle={onToggle}
				rows={flattenForms([source], new Set(expanded ? [source.articleId] : []))}
			/>
		</TooltipProvider>,
	);
	return { onOpen, onToggle };
};

describe("QuizFormsTable", () => {
	it("opens the form from its row and only toggles from the chevron", () => {
		const { onOpen, onToggle } = renderTable(false);
		fireEvent.click(screen.getByLabelText("enterprise.admin.quiz.forms.toggle-versions"));
		expect(onToggle).toHaveBeenCalledWith(7);
		expect(onOpen).not.toHaveBeenCalled();

		fireEvent.click(screen.getByText("Охрана труда"));
		expect(onOpen).toHaveBeenCalledWith(7, null);
	});

	it("opens a version from its row and marks the newest as current", () => {
		const { onOpen } = renderTable(true);
		expect(screen.getByText("enterprise.admin.quiz.forms.version.current")).toBeTruthy();
		fireEvent.click(screen.getByText("enterprise.admin.quiz.forms.version.current"));
		expect(onOpen).toHaveBeenCalledWith(7, "h1");
		expect(screen.getAllByText(/enterprise\.admin\.quiz\.forms\.version\.label/)).toHaveLength(2);
	});

	it("makes a version row reachable from the keyboard through its own button", () => {
		const { onOpen } = renderTable(true);
		const versionButton = screen
			.getAllByRole("button")
			.find((button) => button.textContent?.includes("enterprise.admin.quiz.forms.version.label"));
		expect(versionButton).toBeTruthy();
		fireEvent.click(versionButton);
		expect(onOpen).toHaveBeenCalledTimes(1);
		expect(onOpen).toHaveBeenCalledWith(7, "h1");
	});

	it("shows no expand arrow for a single-version form", () => {
		renderTable(false, singleVersionForm);
		expect(screen.queryByLabelText("enterprise.admin.quiz.forms.toggle-versions")).toBeNull();
	});

	it("shows the empty state without rows", () => {
		render(
			<TooltipProvider>
				<QuizFormsTable onOpen={jest.fn()} onToggle={jest.fn()} rows={[]} />
			</TooltipProvider>,
		);
		expect(screen.getByText("settings-empty.quiz-forms.title")).toBeTruthy();
	});

	it("shows its header with the loading row, not the empty state, while the forms load", () => {
		render(
			<TooltipProvider>
				<QuizFormsTable isLoading onOpen={jest.fn()} onToggle={jest.fn()} rows={[]} />
			</TooltipProvider>,
		);
		expect(screen.getByText("enterprise.admin.quiz.forms.columns.title")).toBeTruthy();
		expect(screen.getByText("loading")).toBeTruthy();
		expect(screen.queryByText("settings-empty.quiz-forms.title")).toBeNull();
	});

	it("shows the filtered empty state when filters match nothing", () => {
		render(
			<TooltipProvider>
				<QuizFormsTable isFiltered onOpen={jest.fn()} onToggle={jest.fn()} rows={[]} />
			</TooltipProvider>,
		);
		expect(screen.getByText("settings-empty.quiz-filtered.title")).toBeTruthy();
	});
});
