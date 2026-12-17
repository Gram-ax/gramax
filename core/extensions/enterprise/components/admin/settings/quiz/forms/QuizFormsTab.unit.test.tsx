import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { QuizFormsTab } from "./QuizFormsTab";

let mockStatus: "loading" | "ready" = "loading";
jest.mock("./useQuizForms", () => ({
	useQuizForms: () => ({
		status: mockStatus,
		retry: jest.fn(),
		rows: [],
		search: "",
		setSearch: jest.fn(),
		type: null,
		setType: jest.fn(),
		allExpanded: false,
		toggle: jest.fn(),
		toggleAll: jest.fn(),
		titleOf: () => "",
	}),
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (key: string) => key,
	getCurrentLanguage: () => "en",
}));

const tab = (isLoading: boolean) => (
	<TooltipProvider>
		<QuizFormsTab isHealthy isLoading={isLoading} onOpen={jest.fn()} tabs={null} />
	</TooltipProvider>
);

test("loads its forms inside the table, under its header", () => {
	mockStatus = "loading";
	render(tab(false));
	expect(screen.getByText("enterprise.admin.quiz.forms.columns.title")).toBeTruthy();
	expect(screen.getByText("loading")).toBeTruthy();
});

test("keeps loading in the table while the page is still loading, with no empty state", () => {
	mockStatus = "ready";
	render(tab(true));
	expect(screen.getByText("loading")).toBeTruthy();
	expect(screen.queryByText("settings-empty.quiz-forms.title")).toBeNull();
});
