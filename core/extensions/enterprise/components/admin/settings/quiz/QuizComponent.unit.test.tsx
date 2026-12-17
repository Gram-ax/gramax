import { render } from "@testing-library/react";
import QuizComponent from "./QuizComponent";

let mockInitialLoading = true;
let mockHealthy: boolean | undefined;
let mockEnabled = true;
let mockTab: "forms" | "answers" = "forms";
const mockNoSettings = {};
const mockOn = { quiz: { enabled: true } };
const mockOff = { quiz: { enabled: false } };
let mockShown: Record<string, { isHealthy: boolean; isLoading: boolean }>;

jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => ({
		settings: mockInitialLoading ? mockNoSettings : mockEnabled ? mockOn : mockOff,
		update: jest.fn(),
		ensureLoaded: jest.fn(),
		isInitialLoading: () => mockInitialLoading,
		isRefreshing: () => false,
		getTabError: () => null,
		healthcheckDataProvider: jest.fn(),
	}),
}));
jest.mock("@ext/enterprise/components/admin/settings/HealthCheck", () => ({
	useHealthCheck: () => ({ isHealthy: mockHealthy, recheck: jest.fn() }),
}));
jest.mock("@ext/enterprise/components/admin/settings/quiz/useQuizView", () => ({
	useQuizView: () => ({ view: { tab: mockTab }, openForm: jest.fn(), back: jest.fn(), setTab: jest.fn() }),
}));
jest.mock("@ext/enterprise/components/admin/settings/quiz/QuizPageHeader", () => ({ QuizPageHeader: () => null }));
jest.mock("@ext/enterprise/components/admin/settings/quiz/QuizTabs", () => ({ QuizTabs: () => null }));
jest.mock("@ext/enterprise/components/admin/settings/quiz/forms/QuizFormsTab", () => ({
	QuizFormsTab: (props: { isHealthy: boolean; isLoading: boolean }) => {
		mockShown.forms = props;
		return null;
	},
}));
jest.mock("@ext/enterprise/components/admin/settings/quiz/components/QuizTestsTable", () => ({
	QuizTestsTable: (props: { isHealthy: boolean; isLoading: boolean }) => {
		mockShown.answers = props;
		return null;
	},
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (key: string) => key,
}));

beforeEach(() => {
	mockShown = {};
	mockEnabled = true;
});

test.each(["forms", "answers"] as const)(
	"shows the %s table loading in it while the quiz settings and the database are checked",
	(tab) => {
		mockTab = tab;
		mockInitialLoading = true;
		mockHealthy = undefined;
		const view = render(<QuizComponent />);
		expect(mockShown[tab]).toMatchObject({ isLoading: true, isHealthy: false });

		mockInitialLoading = false;
		mockHealthy = true;
		view.rerender(<QuizComponent />);
		expect(mockShown[tab]).toMatchObject({ isLoading: false, isHealthy: true });
	},
);

test("drops the table once the quiz module is known to be off", () => {
	mockTab = "forms";
	mockInitialLoading = false;
	mockHealthy = true;
	mockEnabled = false;
	render(<QuizComponent />);
	expect(mockShown).toEqual({});
});
