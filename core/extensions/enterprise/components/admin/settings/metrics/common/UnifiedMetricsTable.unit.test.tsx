import { render, screen, waitFor } from "@testing-library/react";
import type { ColumnDef } from "@ui-kit/DataTable";
import { UnifiedMetricsTable } from "./UnifiedMetricsTable";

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

type Row = { query: string };
const columns: ColumnDef<Row>[] = [{ accessorKey: "query", header: "Query" }];
const sorting = {
	sortBy: "query",
	sortOrder: "desc" as const,
	onSortChange: jest.fn(),
	createSortableColumns: () => columns,
};
const dependencies = ["2026-11-01"];

const table = (isLoading: boolean, dataLoader: jest.Mock, initialRows: Row[] = []) => (
	<UnifiedMetricsTable<Row>
		dataLoader={dataLoader}
		dependencies={dependencies}
		getRowId={(row) => row.query}
		initialData={{ rows: initialRows, cursor: null, hasMore: false }}
		isLoading={isLoading}
		sorting={sorting}
		title="Queries"
	/>
);

test("shows its header with the loading row while the page loads, then the page's rows, without asking for them", () => {
	const dataLoader = jest.fn();
	const view = render(table(true, dataLoader));
	expect(screen.getByRole("columnheader", { name: "Query" })).toBeTruthy();
	expect(screen.getByText("loading")).toBeTruthy();

	view.rerender(table(false, dataLoader, [{ query: "install" }]));
	expect(screen.getByRole("cell", { name: "install" })).toBeTruthy();
	expect(dataLoader).not.toHaveBeenCalled();
});

test("asks for its rows only once the page has loaded", async () => {
	const dataLoader = jest.fn(async () => ({ data: [{ query: "ratings" }], nextCursor: null, hasMore: false }));
	const view = render(table(true, dataLoader));
	expect(dataLoader).not.toHaveBeenCalled();

	view.rerender(table(false, dataLoader));
	await waitFor(() => expect(screen.getByRole("cell", { name: "ratings" })).toBeTruthy());
	expect(dataLoader).toHaveBeenCalledTimes(1);
});
