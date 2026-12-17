import { act, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import MetricsTable from "./MetricsTable";
import type { MetricsTableRow } from "./MetricsTableConfig";

let mockSettings: object = {};
jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => ({ settings: mockSettings }),
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (key: string) => key,
}));

const originalIntersectionObserver = global.IntersectionObserver;
beforeAll(() => {
	global.IntersectionObserver = jest.fn(() => ({
		observe: jest.fn(),
		unobserve: jest.fn(),
		disconnect: jest.fn(),
	})) as unknown as typeof IntersectionObserver;
});
afterAll(() => {
	global.IntersectionObserver = originalIntersectionObserver;
});

type Page = { data: MetricsTableRow[]; nextCursor: number | null; hasMore: boolean };

const article = (id: number, articleName: string): MetricsTableRow => ({
	id,
	catalogName: "docs",
	parentArticle: "",
	articleName,
	path: `/docs/${id}`,
	visitors: 1,
	visits: 1,
	pageviews: 1,
});

test("asks for no rows while the page loads, then goes on after the page it loaded, without repeating it", async () => {
	let resolvePage: (page: Page) => void = () => {};
	const getMetricsTableData = jest.fn(
		(_cursor?: number) =>
			new Promise<Page>((resolve) => {
				resolvePage = resolve;
			}),
	);
	const table = (isLoading: boolean) => (
		<TooltipProvider>
			<MetricsTable
				getMetricsTableData={getMetricsTableData}
				isLoading={isLoading}
				loadFilteredChartData={async () => null}
				onFilteredChartDataChange={jest.fn()}
				onSortChange={jest.fn()}
				sortBy="pageviews"
				sortOrder="desc"
			/>
		</TooltipProvider>
	);

	const view = render(table(true));
	expect(screen.getByText("loading")).toBeTruthy();
	expect(getMetricsTableData).not.toHaveBeenCalled();

	// The page's data and the end of its loading arrive in one render.
	mockSettings = { metrics: { tableData: [article(1, "First")], hasMore: true, nextCursor: 1 } };
	view.rerender(table(false));
	expect(getMetricsTableData).toHaveBeenCalledTimes(1);
	expect(getMetricsTableData.mock.calls[0][0]).toBe(1);

	await act(async () => resolvePage({ data: [article(2, "Second")], nextCursor: null, hasMore: false }));
	expect(screen.getAllByText("First")).toHaveLength(1);
	expect(screen.getByText("Second")).toBeTruthy();
});
