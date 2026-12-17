import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import SearchMetricsComponent from "./SearchMetricsComponent";

let mockInitialLoading = true;
let mockHealthy: boolean | undefined;
let mockActions: ReactElement<{ children: ReactElement<{ disabled: boolean }>[] }> | undefined;
let mockTables: Record<string, boolean>;
let mockChartShown: boolean;

jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => ({
		settings: mockInitialLoading ? {} : { searchMetrics: { chartData: [{ date: "2026-11-01" }], tableData: [] } },
		ensureLoaded: jest.fn(),
		getSearchTableData: jest.fn(),
		getTabError: () => null,
		isInitialLoading: () => mockInitialLoading,
		isRefreshing: () => false,
		healthcheckDataProvider: jest.fn(),
	}),
}));
jest.mock("@ext/enterprise/components/admin/settings/HealthCheck", () => ({
	useHealthCheck: () => ({ isHealthy: mockHealthy, recheck: jest.fn() }),
}));
jest.mock("@ext/enterprise/components/admin/hooks/useAdminHeader", () => ({
	useAdminHeader: ({ actions }: { actions: typeof mockActions }) => {
		mockActions = actions;
	},
}));
const mockSort = { sortBy: "count", sortOrder: "desc" };
jest.mock("../filters", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => ({
		filters: {
			startDate: "2026-11-01",
			endDate: "2026-11-30",
			chart: { visibleMetrics: {} },
			queriesTable: mockSort,
			queriesDetailsTable: mockSort,
			articleRatingTable: mockSort,
		},
		setFilters: jest.fn(),
	}),
}));
function mockTableModule(name: string) {
	return {
		// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
		__esModule: true,
		default: ({ isLoading }: { isLoading: boolean }) => {
			mockTables[name] = isLoading;
			return null;
		},
	};
}
jest.mock("./table/SearchMetricsTable", () => mockTableModule("queries"));
jest.mock("./details/SearchQueryDetailsTable", () => mockTableModule("details"));
jest.mock("./ratings/ArticleRatingsTable", () => mockTableModule("ratings"));
jest.mock("../components/chart/MetricsChart", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => {
		mockChartShown = true;
		return null;
	},
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (key: string) => key,
}));

beforeEach(() => {
	mockTables = {};
	mockChartShown = false;
});

test("shows its three tables loading in them, with the filters held, while the metrics and the database are checked", () => {
	mockInitialLoading = true;
	mockHealthy = undefined;
	const view = render(<SearchMetricsComponent />);
	expect(mockTables).toEqual({ queries: true, details: true, ratings: true });
	expect(mockChartShown).toBe(false);
	expect(mockActions?.props.children.every((filter) => filter.props.disabled)).toBe(true);

	mockInitialLoading = false;
	mockHealthy = true;
	view.rerender(<SearchMetricsComponent />);
	expect(mockTables).toEqual({ queries: false, details: false, ratings: false });
	expect(mockChartShown).toBe(true);
});

test("replaces the tables with the database message once the database is known to be down", () => {
	mockInitialLoading = false;
	mockHealthy = false;
	render(<SearchMetricsComponent />);
	expect(mockTables).toEqual({});
	expect(mockActions).toBeUndefined();
});
