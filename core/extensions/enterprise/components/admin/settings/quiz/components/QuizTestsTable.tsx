import Date from "@components/Atoms/Date";
import useWatch from "@core-ui/hooks/useWatch";
import { cn } from "@core-ui/utils/cn";
import { useAdminNavigation } from "@ext/enterprise/components/admin/contexts/AdminNavigationContext";
import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { useDirectoryNames } from "@ext/enterprise/components/admin/hooks/useDirectoryNames";
import { ReportUser } from "@ext/enterprise/components/admin/settings/feedback/ReportUser";
import { loadVisibleRows } from "@ext/enterprise/components/admin/settings/quiz/components/loadVisibleRows";
import { QuizScanMore } from "@ext/enterprise/components/admin/settings/quiz/components/QuizScanMore";
import {
	ALL_QUIZ_RESULTS,
	type QuizTableFilters,
	TableControls,
} from "@ext/enterprise/components/admin/settings/quiz/components/QuizTableControls";
import { TestInfo } from "@ext/enterprise/components/admin/settings/quiz/components/QuizTestInfo";
import { resultLabel } from "@ext/enterprise/components/admin/settings/quiz/components/resultLabel";
import {
	LazyInfinityTable,
	type RequestCursor,
	type RequestData,
} from "@ext/enterprise/components/admin/ui-kit/table/LazyInfinityTable/LazyInfinityTable";
import { TABLE_EDIT_COLUMN_CODE } from "@ext/enterprise/components/admin/ui-kit/table/TableComponent";
import { Page } from "@ext/enterprise/types/Page";
import t from "@ext/localization/locale/translate";
import { SettingsEmptyState } from "@ext/settings/components/shared";
import { IconButton } from "@ui-kit/Button";
import { type ColumnDef, getCoreRowModel, getFilteredRowModel, useReactTable } from "@ui-kit/DataTable";
import { toast } from "@ui-kit/Toast";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import dayjs from "dayjs";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { attemptDuration, formatDuration } from "../analytics/attemptDuration";
import type { SiblingsOf } from "../analytics/attemptSiblings";
import { useCachedQuizForms } from "../forms/useCachedQuizForms";
import type { QuizTest } from "../types/QuizComponentTypes";
import { type VersionNumbers, versionNumberOf, versionNumbers } from "./versionNumbers";

const RESULT_COLUMN_ID = "result";
const TITLE_COLUMN_ID = "title";

const isSurvey = (test: QuizTest) => test.test_mode === "survey";

const buildColumns = (
	_versionOf: (test: QuizTest) => number | null,
	nameOf: (mail: string) => string,
): ColumnDef<QuizTest>[] => [
	{
		id: TABLE_EDIT_COLUMN_CODE,
		accessorKey: "id",
		header: "",
		size: 44,
		enableHiding: false,
		cell: () => <IconButton className="h-auto p-0 align-middle" icon={"maximize-2"} size="md" variant="text" />,
	},
	{
		accessorKey: "user",
		header: () => t("user"),
		cell: ({ row }) => <ReportUser mail={row.original.user_mail.trim()} name={nameOf(row.original.user_mail)} />,
	},
	{
		id: TITLE_COLUMN_ID,
		accessorKey: "title",
		header: () => t("enterprise.admin.quiz.users-test-table.test"),
		cell: ({ row }) => (
			<TextOverflowTooltip className="align-middle">{row.original.test_title}</TextOverflowTooltip>
		),
	},
	{
		id: RESULT_COLUMN_ID,
		accessorKey: "result",
		size: 170,
		header: () => t("enterprise.admin.result"),
		cell: ({ row }) => {
			const { text, score } = resultLabel(row.original);
			return (
				<div className="flex items-center gap-2">
					<TextOverflowTooltip className="align-middle">{text}</TextOverflowTooltip>
					{score && <span className="text-muted">{score}</span>}
				</div>
			);
		},
	},
	{
		accessorKey: "version",
		size: 190,
		header: () => t("version"),
		cell: ({ row }) => (
			<span className="flex items-center gap-1 whitespace-nowrap">
				<span>{t("enterprise.admin.quiz.forms.version.label")}</span>
				<span className="text-muted">
					<Date date={row.original.test_version_date} short showTime />
				</span>
			</span>
		),
	},
	{
		id: "duration",
		size: 120,
		header: () => t("enterprise.admin.quiz.duration"),
		cell: ({ row }) =>
			formatDuration(
				attemptDuration({
					startedAt: row.original.started_at,
					createdAt: new globalThis.Date(row.original.created_at),
				}),
			),
	},
	{
		accessorKey: "created_at",
		size: 150,
		header: () => t("enterprise.admin.quiz.users-test-table.created-at"),
		cell: ({ row }) => <Date date={row.original.created_at} />,
	},
];

const PAGE_SIZE = 50;

const useVersionNumbers = (enabled: boolean): VersionNumbers => {
	const loadForms = useCachedQuizForms();
	const [numbers, setNumbers] = useState<VersionNumbers>(() => new Map());
	useEffect(() => {
		if (!enabled) return;
		let cancelled = false;
		loadForms().then(
			(forms) => !cancelled && setNumbers(versionNumbers(forms)),
			() => !cancelled && toast(t("enterprise.admin.quiz.forms.error"), { status: "error" }),
		);
		return () => {
			cancelled = true;
		};
	}, [loadForms, enabled]);
	return numbers;
};

const useReportColumns = (
	tests: QuizTest[],
	scopedToForm: boolean,
	numbers: VersionNumbers,
	nameOf: (mail: string) => string,
) => {
	const onlySurveys = tests.length > 0 && tests.every(isSurvey);
	return useMemo(
		() =>
			buildColumns((test) => versionNumberOf(numbers, test.article_id, test.questions_hash), nameOf).filter(
				(column) =>
					!(onlySurveys && column.id === RESULT_COLUMN_ID) &&
					!(scopedToForm && column.id === TITLE_COLUMN_ID),
			),
		[onlySurveys, scopedToForm, numbers, nameOf],
	);
};

const useEffectiveFilters = (
	filters: QuizTableFilters,
	fixed: Pick<Partial<QuizTableFilters>, "articleId" | "hash" | "from" | "to"> | undefined,
) => {
	const { articleId, hash, from, to } = fixed ?? {};
	const fromMs = from?.getTime();
	const toMs = to?.getTime();
	return useMemo<QuizTableFilters>(() => {
		const { users, tests, result } = filters;
		return {
			users,
			tests,
			result,
			articleId,
			hash,
			from: fromMs === undefined ? undefined : dayjs(fromMs).toDate(),
			to: toMs === undefined ? undefined : dayjs(toMs).toDate(),
		};
	}, [filters, articleId, hash, fromMs, toMs]);
};

const QuizResultsEmptyState = ({ isFiltered }: { isFiltered: boolean }) => {
	const key = isFiltered ? "settings-empty.quiz-filtered" : "settings-empty.quiz";
	return (
		<SettingsEmptyState
			description={t(`${key}.description`)}
			icon={isFiltered ? "filter" : "graduation-cap"}
			opticalCenter={false}
			title={t(`${key}.title`)}
		/>
	);
};

export interface QuizTestsTableProps {
	isHealthy: boolean;
	/** The table shows and loads, but asks for answers only once this is over. */
	isLoading?: boolean;
	fixedFilters?: Pick<Partial<QuizTableFilters>, "articleId" | "hash" | "from" | "to">;
	extraFilter?: (row: QuizTest) => boolean;
	leading?: ReactNode;
	siblingsOf?: SiblingsOf;
	flaggedQuestionIds?: ReadonlySet<string>;
}

export const QuizTestsTable = ({
	isHealthy,
	isLoading,
	fixedFilters,
	extraFilter,
	leading,
	siblingsOf,
	flaggedQuestionIds,
}: QuizTestsTableProps) => {
	const { getQuizUsersAnswers } = useSettings();
	const [isOpen, setIsOpen] = useState(false);
	const [tests, setTests] = useState<QuizTest[]>([]);
	const { pageParams } = useAdminNavigation(Page.QUIZ);
	const [filters, setFilters] = useState<QuizTableFilters>(() => ({
		users: [],
		tests: pageParams?.tests ?? [],
		result: ALL_QUIZ_RESULTS,
	}));
	const cursorRef = useRef<RequestCursor>(null);
	const hasMoreRef = useRef(true);
	const generationRef = useRef(0);
	const scannedRef = useRef(0);
	const [scan, setScan] = useState({ scanned: 0, stalled: false });
	const [isLoadingMore, setIsLoadingMore] = useState(false);
	const scopedToForm = fixedFilters?.articleId !== undefined;
	const { learn, nameOf } = useDirectoryNames();
	useEffect(() => void learn(tests.map((test) => test.user_mail)), [learn, tests]);
	const versionNumbers = useVersionNumbers(isHealthy);
	const reportColumns = useReportColumns(tests, scopedToForm, versionNumbers, nameOf);
	const requestFilters = useEffectiveFilters(filters, fixedFilters);

	const loadOptions = useCallback(async (): Promise<RequestData<QuizTest>> => {
		if (!isHealthy) return { data: [], has_more: false, next_cursor: null };
		const generation = generationRef.current;
		const result = await loadVisibleRows({
			fetchPage: (cursor) => getQuizUsersAnswers(cursor, PAGE_SIZE, requestFilters),
			cursor: cursorRef.current,
			filter: extraFilter,
			target: PAGE_SIZE,
			isStale: () => generation !== generationRef.current,
		});
		if (result.stale) return { data: [], has_more: false, next_cursor: null };
		cursorRef.current = result.cursor;
		hasMoreRef.current = result.hasMore;
		scannedRef.current += result.scanned;
		setScan({
			scanned: scannedRef.current,
			stalled: Boolean(extraFilter) && result.hasMore && result.rows.length < PAGE_SIZE,
		});
		return { data: result.rows, has_more: result.hasMore, next_cursor: result.cursor };
	}, [requestFilters, extraFilter, isHealthy, getQuizUsersAnswers]);

	const table = useReactTable<QuizTest>({
		data: tests,
		columns: reportColumns,
		enableMultiRowSelection: false,
		getFilteredRowModel: getFilteredRowModel(),
		getCoreRowModel: getCoreRowModel(),
	});

	const selectedRow = table.getSelectedRowModel();
	useWatch(() => {
		setIsOpen(selectedRow.rows.length > 0);
	}, [selectedRow.rows]);

	const onClose = useCallback(() => {
		table.resetRowSelection();
	}, [table]);

	useWatch(() => {
		generationRef.current += 1;
		scannedRef.current = 0;
		setScan({ scanned: 0, stalled: false });
		cursorRef.current = null;
		hasMoreRef.current = true;
	}, [requestFilters, extraFilter]);

	const loadMore = useCallback(async () => {
		setIsLoadingMore(true);
		try {
			const { data } = await loadOptions();
			if (data.length) setTests((prev) => [...prev, ...data]);
		} finally {
			setIsLoadingMore(false);
		}
	}, [loadOptions]);

	useEffect(() => {
		return () => {
			cursorRef.current = null;
			hasMoreRef.current = false;
		};
	}, []);

	const isFiltered = filters.users.length > 0 || filters.tests.length > 0 || filters.result.length < 2;

	return (
		<div className="flex gap-4 h-full max-h-full">
			<div className="flex flex-col flex-1 min-h-0 max-h-full gap-2 overflow-hidden">
				<TableControls
					disabled={!isHealthy}
					filters={filters}
					leading={leading}
					scopedToForm={scopedToForm}
					setFilters={setFilters}
				/>
				<div
					className={cn(
						"flex flex-col flex-1 min-h-0 max-h-full",
						scan.stalled && tests.length === 0 && "hidden",
					)}
				>
					<LazyInfinityTable<QuizTest>
						columns={reportColumns}
						deps={[requestFilters, extraFilter, isHealthy]}
						emptyState={<QuizResultsEmptyState isFiltered={isFiltered || Boolean(extraFilter)} />}
						fixedColumns
						hasMore={hasMoreRef.current}
						isLoading={isLoading}
						loadOptions={loadOptions}
						onRowClick={(row) => row.toggleSelected()}
						setData={setTests}
						table={table}
					/>
				</div>
				{scan.stalled && (
					<QuizScanMore
						isEmpty={tests.length === 0}
						isLoading={isLoadingMore}
						onLoadMore={loadMore}
						scanned={scan.scanned}
					/>
				)}
			</div>
			<TestInfo
				flaggedQuestionIds={flaggedQuestionIds}
				isOpen={isOpen}
				nameOf={nameOf}
				onClose={onClose}
				siblingsOf={siblingsOf}
				table={table}
			/>
		</div>
	);
};
