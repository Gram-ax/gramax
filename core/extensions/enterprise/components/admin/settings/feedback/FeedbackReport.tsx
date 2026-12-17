import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { useAdminHeader } from "@ext/enterprise/components/admin/hooks/useAdminHeader";
import MetricsExportActionsMenu from "@ext/enterprise/components/admin/settings/metrics/export/MetricsExportActionsMenu";
import { SelectableTable } from "@ext/enterprise/components/admin/ui-kit/table/SelectableTable";
import { toastNotSaved } from "@ext/enterprise/feedback/logic/toastNotSaved";
import type { Page } from "@ext/enterprise/types/Page";
import { getAdminPageTitle } from "@ext/enterprise/utils/getAdminPageTitle";
import t from "@ext/localization/locale/translate";
import type { ColumnDef, RowSelectionState } from "@ui-kit/DataTable";
import { toast } from "@ui-kit/Toast";
import { type ReactNode, useCallback, useMemo, useState } from "react";
import { ReportHeaderFilters } from "./filters/ReportHeaderFilters";
import { useReportFilters } from "./filters/useReportFilters";
import { ProcessedSelectionDropdown } from "./ProcessedSelectionDropdown";
import { DATE_COLUMN, processedColumn, unsorted } from "./reportColumns";
import { reportQuery } from "./reportQuery";
import type { DateOrder, FeedbackKind, ProcessedRow, ReportOptionsList, ReportPage, ReportQuery } from "./reportTypes";
import { useFeedbackReportShell } from "./useFeedbackReportShell";
import { useReportPages } from "./useReportPages";

const LISTS: ReportOptionsList[] = ["catalogs", "articles", "authors"];

/** The panel of the row opened by its pencil. */
export interface ReportSheetProps<T> {
	row: T | null;
	onClose: () => void;
	/** Marks the row processed, as its checkbox in the table does. */
	onMark: (processed: boolean) => Promise<boolean>;
	/** Something the panel did changed the rows: the report reads them anew. */
	onChange: () => void;
	/** Deletes the opened row, as the selected rows are deleted; a report that deletes nothing gives none. */
	onDelete?: () => Promise<boolean>;
}

interface FeedbackReportProps<T extends ProcessedRow> {
	kind: FeedbackKind;
	page: Page;
	searchPlaceholder: string;
	columns: ColumnDef<T>[];
	load: (query: ReportQuery) => Promise<ReportPage<T> | null>;
	renderSheet: (sheet: ReportSheetProps<T>) => ReactNode;
	/** Deletes one row, as its panel does; with it the selected rows can be deleted together. */
	deleteRow?: (id: string) => Promise<boolean>;
}

/** A report of the readers' feedback: one row per vote or discussion, filtered, marked as processed, exported. */
export const FeedbackReport = <T extends ProcessedRow>({
	kind,
	page,
	searchPlaceholder,
	columns,
	load,
	renderSheet,
	deleteRow,
}: FeedbackReportProps<T>) => {
	const { setFeedbackProcessed, exportFeedbackReport } = useSettings();
	const { filters, setFilters } = useReportFilters();
	const [order, setOrder] = useState<DateOrder>("desc");
	const [version, setVersion] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new version asks for the same rows again
	const query = useMemo(() => reportQuery(filters, order), [filters, order, version]);
	const { placeholder, pending } = useFeedbackReportShell();
	const { rows, isLoading, isLoadingMore, loadMore, markProcessed } = useReportPages(
		load,
		query,
		!placeholder && !pending,
	);
	const [selection, setSelection] = useState<RowSelectionState>({});
	const [isMarking, setIsMarking] = useState(false);
	const selected = Object.keys(selection).filter((id) => selection[id]);

	const [opened, setOpened] = useState<T | null>(null);
	// The opened row as the table has it now, marked or not; a row that left the table stays as it was opened.
	const openedRow = opened && (rows.find((row) => row.id === opened.id) ?? opened);

	// Every mark of the report goes here: the checkbox of a row, the action on the selected rows and the panels.
	const mark = useCallback(
		async (ids: string[], processed: boolean) => {
			setIsMarking(true);
			try {
				const mark = await setFeedbackProcessed({ kind, ids, processed });
				if (!mark) toastNotSaved();
				else {
					markProcessed(ids, processed, mark);
					setSelection({});
				}
				return Boolean(mark);
			} finally {
				setIsMarking(false);
			}
		},
		[setFeedbackProcessed, kind, markProcessed],
	);

	// One request a row, the way a row is deleted from its panel; what did not go stays, and one toast says so.
	const removeSelected = useCallback(
		async (ids: string[]) => {
			if (!deleteRow) return;
			setIsMarking(true);
			try {
				let failed = 0;
				for (const id of ids) if (!(await deleteRow(id))) failed++;
				if (failed) toast(t(`enterprise.admin.feedback.report.${kind}.delete-error`), { status: "error" });
				setSelection({});
				setVersion((previous) => previous + 1);
			} finally {
				setIsMarking(false);
			}
		},
		[deleteRow, kind],
	);

	const serverSorting = useMemo(
		() => ({
			sorting: [{ id: DATE_COLUMN, desc: order === "desc" }],
			// The date is the only column to sort by: any click on it turns the order around.
			onSortingChange: () => setOrder((previous) => (previous === "desc" ? "asc" : "desc")),
		}),
		[order],
	);
	const shownColumns = useMemo(() => unsorted([...columns, processedColumn<T>(mark)]), [columns, mark]);
	const onExport = useCallback(
		(format: "csv" | "xlsx", locale: "en" | "ru", signal: AbortSignal) => {
			const { cursor: _, ...params } = query;
			return exportFeedbackReport(kind, { ...params, format, locale }, signal);
		},
		[exportFeedbackReport, kind, query],
	);

	useAdminHeader({
		title: getAdminPageTitle(page),
		actions: placeholder ? undefined : (
			<div className="flex gap-2">
				<ProcessedSelectionDropdown
					isMarking={isMarking}
					onDelete={deleteRow && (() => void removeSelected(selected))}
					onMark={(processed) => void mark(selected, processed)}
					selectedCount={selected.length}
				/>
				<ReportHeaderFilters
					filters={filters}
					kind={kind}
					lists={LISTS}
					onChange={(update) => {
						setSelection({});
						setFilters(update);
					}}
					searchPlaceholder={searchPlaceholder}
				/>
				<MetricsExportActionsMenu
					disabled={isLoading}
					fileName={`${kind}-${filters.startDate}-${filters.endDate}`}
					onExport={onExport}
					titles={{
						process: t(`enterprise.admin.feedback.report.${kind}.export-process`),
						error: t(`enterprise.admin.feedback.report.${kind}.export-error`),
					}}
				/>
			</div>
		),
	});

	if (placeholder) return <div className="flex items-center justify-center h-full">{placeholder}</div>;

	return (
		<div className="h-full flex flex-col">
			<SelectableTable<T>
				className="flex flex-col min-h-0"
				columns={shownColumns}
				data={rows}
				fixedColumns
				getRowId={(row) => row.id}
				isLoading={isLoading || pending}
				isLoadingMore={isLoadingMore}
				onBottomReached={loadMore}
				onRowClick={setOpened}
				onRowSelectionChange={setSelection}
				rowSelection={selection}
				serverSorting={serverSorting}
			/>
			{renderSheet({
				row: openedRow,
				onClose: () => setOpened(null),
				onMark: (processed) => (openedRow ? mark([openedRow.id], processed) : Promise.resolve(false)),
				onChange: () => setVersion((previous) => previous + 1),
				onDelete:
					deleteRow &&
					(async () => {
						if (!openedRow) return false;
						const deleted = await deleteRow(openedRow.id);
						if (!deleted)
							toast(t(`enterprise.admin.feedback.report.${kind}.delete-error`), { status: "error" });
						else {
							setOpened(null);
							setVersion((previous) => previous + 1);
						}
						return deleted;
					}),
			})}
		</div>
	);
};
