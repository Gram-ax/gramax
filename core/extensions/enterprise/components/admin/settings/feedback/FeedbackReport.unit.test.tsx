import { act, render } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";
import { FeedbackReport, type ReportSheetProps } from "./FeedbackReport";
import type { ProcessedRow, ReportQuery } from "./reportTypes";

type TableProps = {
	data: ProcessedRow[];
	columns: { id?: string; size?: number; cell?: (context: unknown) => ReactNode }[];
	fixedColumns?: boolean;
	isLoading?: boolean;
	onBottomReached: () => void;
	onRowSelectionChange: (selection: Record<string, boolean>) => void;
	onRowClick: (row: ProcessedRow) => void;
	rowSelection: Record<string, boolean>;
	serverSorting: { sorting: { id: string; desc: boolean }[]; onSortingChange: (sorting: unknown[]) => void };
};

let mockTable: TableProps;
// The header goes to the admin header outlet; here the table draws it, so it renders in the same pass.
let mockPending = false;
let mockHeader: ReactNode = null;
let mockMark: { selectedCount: number; onMark: (processed: boolean) => void; onDelete?: () => void };
let mockHeaderFilters: { onChange: (update: object) => void };
let mockExport: { onExport: (format: "csv", locale: "ru", signal: AbortSignal) => Promise<Blob> };
let sheet: ReportSheetProps<ProcessedRow>;
const mockProcessed = jest.fn();
const mockNotSaved = jest.fn();
const mockToast = jest.fn();
const mockDelete = jest.fn();
const mockExportReport = jest.fn();

jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => ({ setFeedbackProcessed: mockProcessed, exportFeedbackReport: mockExportReport }),
}));
jest.mock("@ui-kit/Toast", () => ({ toast: (...args: unknown[]) => mockToast(...args) }));
jest.mock("@ext/enterprise/feedback/logic/toastNotSaved", () => ({ toastNotSaved: () => mockNotSaved() }));
let mockPlaceholder: ReactNode = null;
jest.mock("./useFeedbackReportShell", () => ({
	useFeedbackReportShell: () => ({ placeholder: mockPlaceholder, pending: mockPending }),
}));
jest.mock("@ext/enterprise/components/admin/hooks/useAdminHeader", () => ({
	useAdminHeader: ({ actions }: { actions?: ReactNode }) => {
		mockHeader = actions;
	},
}));
jest.mock("./ProcessedSelectionDropdown", () => ({
	ProcessedSelectionDropdown: (props: typeof mockMark) => {
		mockMark = props;
		return null;
	},
}));
jest.mock("./filters/ReportHeaderFilters", () => ({
	ReportHeaderFilters: (props: typeof mockHeaderFilters) => {
		mockHeaderFilters = props;
		return null;
	},
}));
jest.mock("@ext/enterprise/components/admin/settings/metrics/export/MetricsExportActionsMenu", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (props: typeof mockExport) => {
		mockExport = props;
		return null;
	},
}));
jest.mock("@ext/enterprise/components/admin/ui-kit/table/SelectableTable", () => ({
	SelectableTable: (props: TableProps) => {
		mockTable = props;
		return <>{mockHeader}</>;
	},
}));
jest.mock("@ext/enterprise/components/admin/settings/metrics/filters/constants", () => ({
	getDefaultViewFilters: () => ({ interval: "custom", startDate: "2026-10-01", endDate: "2026-10-27" }),
}));

const MARK = { processedAt: "2026-11-27T10:00:00.000Z", processedBy: { name: "Anna" } };
const row = (id: string, processed = false) =>
	processed ? { id, processed, ...MARK } : { id, processed, processedAt: null, processedBy: null };
const load = jest.fn<Promise<unknown>, [ReportQuery]>();
const settle = () => act(async () => {});

const report = (deleteRow?: (id: string) => Promise<boolean>) => (
	<FeedbackReport
		columns={[{ id: "date" }]}
		deleteRow={deleteRow}
		kind="ratings"
		load={load as never}
		page={"feedback-ratings" as never}
		renderSheet={(props) => {
			sheet = props;
			return null;
		}}
		searchPlaceholder=""
	/>
);
const show = (deleteRow?: (id: string) => Promise<boolean>) => render(report(deleteRow));

beforeEach(() => {
	jest.clearAllMocks();
	mockPending = false;
	mockPlaceholder = null;
	load.mockResolvedValue({ items: [row("3"), row("4")], hasMore: true, nextCursor: 25 });
	mockProcessed.mockResolvedValue(MARK);
});

describe("feedback report", () => {
	test("asks GES for the period, the newest first, and adds the next page at the bottom", async () => {
		show();
		await settle();

		expect(load).toHaveBeenCalledWith({
			catalog: [],
			article: [],
			author: [],
			search: "",
			order: "desc",
			from: new Date(2026, 9, 1).toISOString(),
			to: new Date(2026, 9, 27).toISOString(),
		});
		load.mockResolvedValueOnce({ items: [row("5")], hasMore: false, nextCursor: null });
		await act(async () => mockTable.onBottomReached());

		expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 25 }));
		expect(mockTable.data.map(({ id }) => id)).toEqual(["3", "4", "5"]);
	});

	test("shows the order by date in the table, and turns it around on a click", async () => {
		show();
		await settle();
		expect(mockTable.serverSorting.sorting).toEqual([{ id: "date", desc: true }]);

		await act(async () => mockTable.serverSorting.onSortingChange([]));

		expect(mockTable.serverSorting.sorting).toEqual([{ id: "date", desc: false }]);
		expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ order: "asc" }));
	});

	test("filters by the status picked", async () => {
		show();
		await settle();

		await act(async () => mockHeaderFilters.onChange({ status: "unprocessed" }));

		expect(load).toHaveBeenLastCalledWith(expect.objectContaining({ status: "unprocessed" }));
	});

	test("marks the selected rows as processed for everyone, with who and when, keeps them in place and clears the selection", async () => {
		show();
		await settle();
		act(() => mockTable.onRowSelectionChange({ "3": true, "4": false }));
		expect(mockMark.selectedCount).toBe(1);

		await act(async () => mockMark.onMark(true));

		expect(mockProcessed).toHaveBeenCalledWith({ kind: "ratings", ids: ["3"], processed: true });
		expect(mockTable.data).toEqual([row("3", true), row("4")]);
		expect(mockTable.rowSelection).toEqual({});
	});

	test("ends with a «Processed» mark of fixed width that marks its own row", async () => {
		show();
		await settle();
		const processed = mockTable.columns.at(-1);
		expect(processed).toMatchObject({ id: "processed", size: expect.any(Number) });
		expect(mockTable.fixedColumns).toBe(true);

		const { getByRole } = render(
			<TooltipProvider>{processed.cell({ row: { original: row("4") } })}</TooltipProvider>,
		);
		await act(async () => getByRole("button", { pressed: false }).click());

		expect(mockProcessed).toHaveBeenCalledWith({ kind: "ratings", ids: ["4"], processed: true });
		expect(mockTable.data).toEqual([row("3"), row("4", true)]);
	});

	test("keeps the old rows on the screen while a changed filter reads the new ones", async () => {
		show();
		await settle();
		load.mockReturnValueOnce(new Promise(() => {}));

		await act(async () => mockHeaderFilters.onChange({ status: "unprocessed" }));

		expect(mockTable.data.map(({ id }) => id)).toEqual(["3", "4"]);
	});

	test("shows its table at once, loading in it while the settings and the database are still checked", async () => {
		mockPending = true;
		show();
		await settle();

		expect(mockTable.isLoading).toBe(true);
	});

	test("asks GES for no rows while the module and the database are checked, nor while the report says why it has none", async () => {
		mockPending = true;
		const { rerender } = show();
		await settle();
		expect(load).not.toHaveBeenCalled();

		mockPending = false;
		mockPlaceholder = <p>module off</p>;
		rerender(report());
		await settle();
		expect(load).not.toHaveBeenCalled();

		mockPlaceholder = null;
		rerender(report());
		await settle();
		expect(load).toHaveBeenCalledTimes(1);
	});

	test("reads the rows again when the error that replaced the report is retried", async () => {
		const { rerender } = show();
		await settle();
		expect(load).toHaveBeenCalledTimes(1);

		mockPlaceholder = <p>error</p>;
		rerender(report());
		await settle();
		mockPlaceholder = null;
		rerender(report());
		await settle();

		expect(load).toHaveBeenCalledTimes(2);
		expect(mockTable.isLoading).toBe(false);
	});

	test("keeps the rows and the selection when GES refuses the mark", async () => {
		mockProcessed.mockResolvedValue(null);
		show();
		await settle();
		act(() => mockTable.onRowSelectionChange({ "3": true }));

		await act(async () => mockMark.onMark(true));

		expect(mockTable.data).toEqual([row("3"), row("4")]);
		expect(mockTable.rowSelection).toEqual({ "3": true });
		expect(mockNotSaved).toHaveBeenCalledTimes(1);
	});

	test("gives the panel of the opened row the row as the table has it, and marks it as the table does", async () => {
		show();
		await settle();
		act(() => mockTable.onRowClick(row("3")));
		expect(sheet.row).toEqual(row("3"));

		await act(async () => expect(await sheet.onMark(true)).toBe(true));

		expect(mockProcessed).toHaveBeenCalledWith({ kind: "ratings", ids: ["3"], processed: true });
		expect(sheet.row).toEqual(row("3", true));
		expect(mockTable.data).toEqual([row("3", true), row("4")]);
	});

	test("exports with the filters of the report, not a page", async () => {
		show();
		await settle();
		await act(async () => mockHeaderFilters.onChange({ status: "processed" }));

		await mockExport.onExport("csv", "ru", new AbortController().signal);

		expect(mockExportReport).toHaveBeenCalledWith(
			"ratings",
			expect.objectContaining({ status: "processed", order: "desc", format: "csv", locale: "ru" }),
			expect.anything(),
		);
		expect(mockExportReport.mock.calls[0][1]).not.toHaveProperty("cursor");
	});

	test("offers no deletion in a report that deletes nothing", async () => {
		show();
		await settle();
		act(() => mockTable.onRowSelectionChange({ "3": true }));

		expect(mockMark.onDelete).toBeUndefined();
	});

	test("deletes the selected rows one by one, reads the report again and clears the selection", async () => {
		mockDelete.mockResolvedValue(true);
		show(mockDelete);
		await settle();
		act(() => mockTable.onRowSelectionChange({ "3": true, "4": true }));
		const reads = load.mock.calls.length;

		await act(async () => mockMark.onDelete());

		expect(mockDelete.mock.calls).toEqual([["3"], ["4"]]);
		expect(load.mock.calls.length).toBe(reads + 1);
		expect(mockTable.rowSelection).toEqual({});
		expect(mockToast).not.toHaveBeenCalled();
	});

	test("says once that some rows were not deleted, and still reads the report again", async () => {
		mockDelete.mockResolvedValueOnce(false).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
		load.mockResolvedValue({ items: [row("3"), row("4"), row("5")], hasMore: false, nextCursor: null });
		show(mockDelete);
		await settle();
		act(() => mockTable.onRowSelectionChange({ "3": true, "4": true, "5": true }));
		const reads = load.mock.calls.length;

		await act(async () => mockMark.onDelete());

		expect(mockDelete).toHaveBeenCalledTimes(3);
		expect(mockToast).toHaveBeenCalledTimes(1);
		expect(load.mock.calls.length).toBe(reads + 1);
	});
});
