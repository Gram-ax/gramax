import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import ViewMetricsComponent from "./ViewMetricsComponent";

let mockInitialLoading = true;
let mockHealthy: boolean | undefined;
let mockActions: ReactElement<{ children: ReactElement<{ disabled: boolean }>[] }> | undefined;
let mockTable: { isLoading: boolean } | null;
let mockChartShown: boolean;

jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => ({
		settings: mockInitialLoading ? {} : { metrics: { chartData: [{ date: "2026-11-01" }], tableData: [] } },
		ensureLoaded: jest.fn(),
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
jest.mock("@ext/enterprise/components/admin/settings/metrics/filters", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => ({
		filters: { startDate: "2026-11-01", endDate: "2026-11-30", visibleMetrics: {}, sortBy: "pageviews" },
		setFilters: jest.fn(),
	}),
}));
jest.mock("./chart/useVisitorsCount", () => ({ useVisitorsCount: () => null }));
jest.mock("../components/chart/MetricsChart", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => {
		mockChartShown = true;
		return null;
	},
}));
jest.mock("./table/MetricsTable", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (props: { isLoading: boolean }) => {
		mockTable = props;
		return null;
	},
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (key: string) => key,
}));

beforeEach(() => {
	mockTable = null;
	mockChartShown = false;
});

test("shows the table loading in it, with the filters held, while the metrics and the database are still checked", () => {
	mockInitialLoading = true;
	mockHealthy = undefined;
	const view = render(<ViewMetricsComponent />);
	expect(mockTable?.isLoading).toBe(true);
	expect(mockChartShown).toBe(false);
	expect(mockActions?.props.children.every((filter) => filter.props.disabled)).toBe(true);

	mockInitialLoading = false;
	mockHealthy = true;
	view.rerender(<ViewMetricsComponent />);
	expect(mockTable?.isLoading).toBe(false);
	expect(mockChartShown).toBe(true);
	expect(mockActions?.props.children.some((filter) => filter.props.disabled)).toBe(false);
});

test("replaces the table with the database message once the database is known to be down", () => {
	mockInitialLoading = false;
	mockHealthy = false;
	render(<ViewMetricsComponent />);
	expect(mockTable).toBeNull();
	expect(mockActions).toBeUndefined();
});
