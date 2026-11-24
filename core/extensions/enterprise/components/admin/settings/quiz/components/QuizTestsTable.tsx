import Date from "@components/Atoms/Date";
import useWatch from "@core-ui/hooks/useWatch";
import DateUtils from "@core-ui/utils/dateUtils";
import { useAdminNavigation } from "@ext/enterprise/components/admin/contexts/AdminNavigationContext";
import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import {
	type QuizTableFilters,
	TableControls,
} from "@ext/enterprise/components/admin/settings/quiz/components/QuizTableControls";
import { TestInfo } from "@ext/enterprise/components/admin/settings/quiz/components/QuizTestInfo";
import {
	LazyInfinityTable,
	type RequestCursor,
	type RequestData,
} from "@ext/enterprise/components/admin/ui-kit/table/LazyInfinityTable/LazyInfinityTable";
import { TABLE_EDIT_COLUMN_CODE } from "@ext/enterprise/components/admin/ui-kit/table/TableComponent";
import { Page } from "@ext/enterprise/types/Page";
import t from "@ext/localization/locale/translate";
import { IconButton } from "@ui-kit/Button";
import { type ColumnDef, getCoreRowModel, getFilteredRowModel, useReactTable } from "@ui-kit/DataTable";
import { TextOverflowTooltip, Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { QuizTest } from "../types/QuizComponentTypes";

const RESULT_COLUMN_ID = "result";

const isSurvey = (test: QuizTest) => test.test_mode === "survey";

const columns: ColumnDef<QuizTest>[] = [
	{
		id: TABLE_EDIT_COLUMN_CODE,
		accessorKey: "id",
		header: "",
		size: 32,
		enableHiding: false,
		cell: () => <IconButton className="h-auto p-0 align-middle" icon={"maximize-2"} size="md" variant="text" />,
	},
	{
		accessorKey: "user",
		header: () => t("user"),
		cell: ({ row }) => <TextOverflowTooltip className="align-middle">{row.original.user_mail}</TextOverflowTooltip>,
	},
	{
		accessorKey: "title",
		header: () => t("enterprise.admin.quiz.users-test-table.test"),
		cell: ({ row }) => (
			<TextOverflowTooltip className="align-middle">{row.original.test_title}</TextOverflowTooltip>
		),
	},
	{
		id: RESULT_COLUMN_ID,
		accessorKey: "result",
		header: () => t("enterprise.admin.result"),
		cell: ({ row }) => {
			if (isSurvey(row.original)) return null;
			const isNullQuestion = row.original.successful === null;
			return (
				<div className="flex items-center gap-2">
					<TextOverflowTooltip className="align-middle">
						{row.original.successful === true || row.original.successful === null
							? t("enterprise.admin.passed")
							: t("enterprise.admin.failed")}
					</TextOverflowTooltip>
					<Tooltip>
						<TooltipTrigger asChild>
							<IconButton
								className="p-0 rounded-none align-middle h-auto"
								icon="info"
								size="sm"
								variant="text"
							/>
						</TooltipTrigger>
						<TooltipContent className="font-sans font-normal">
							{isNullQuestion
								? t("enterprise.admin.quiz.users-test-table.result.free")
								: t("enterprise.admin.quiz.users-test-table.result.tooltip")
										.replace("{countOfCorrectAnswers}", row.original.score.toString())
										.replace("{countQuestions}", row.original.questions_count.toString())}
						</TooltipContent>
					</Tooltip>
				</div>
			);
		},
	},
	{
		accessorKey: "version",
		header: () => t("version"),
		cell: ({ row }) => (
			<span>
				<TextOverflowTooltip className="align-middle cursor">
					{DateUtils.getDateViewModel(row.original.test_version_date)}
				</TextOverflowTooltip>
			</span>
		),
	},
	{
		accessorKey: "created_at",
		header: () => t("enterprise.admin.quiz.users-test-table.created-at"),
		cell: ({ row }) => <Date date={row.original.created_at} />,
	},
];

const PAGE_SIZE = 50;

const useReportColumns = (tests: QuizTest[]) => {
	const onlySurveys = tests.length > 0 && tests.every(isSurvey);
	return useMemo(
		() => (onlySurveys ? columns.filter((column) => column.id !== RESULT_COLUMN_ID) : columns),
		[onlySurveys],
	);
};

export const QuizTestsTable = ({ isHealthy }: { isHealthy: boolean }) => {
	const { getQuizUsersAnswers } = useSettings();
	const [isOpen, setIsOpen] = useState(false);
	const [tests, setTests] = useState<QuizTest[]>([]);
	const { pageParams } = useAdminNavigation(Page.QUIZ);
	const [filters, setFilters] = useState<QuizTableFilters>(() => ({
		users: [],
		tests: pageParams?.tests ?? [],
		result: ["passed", "failed"],
	}));
	const cursorRef = useRef<RequestCursor>(null);
	const hasMoreRef = useRef(true);
	const reportColumns = useReportColumns(tests);

	const loadOptions = useCallback(async (): Promise<RequestData<QuizTest>> => {
		if (!isHealthy) return { data: [], has_more: false, next_cursor: null };
		const response = await getQuizUsersAnswers(cursorRef.current, PAGE_SIZE, filters);
		if (response.next_cursor) cursorRef.current = response.next_cursor;
		hasMoreRef.current = response.has_more;
		return response;
	}, [filters, isHealthy, getQuizUsersAnswers]);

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
		cursorRef.current = null;
		hasMoreRef.current = true;
	}, [filters]);

	useEffect(() => {
		return () => {
			cursorRef.current = null;
			hasMoreRef.current = false;
		};
	}, []);

	return (
		<div className="flex gap-4 h-full max-h-full">
			<div className="flex flex-col flex-1 min-h-0 max-h-full gap-2 overflow-hidden">
				<TableControls disabled={!isHealthy} filters={filters} setFilters={setFilters} />
				<div className="flex-1 min-h-0 max-h-full">
					<LazyInfinityTable<QuizTest>
						columns={reportColumns}
						deps={[filters, isHealthy]}
						hasMore={hasMoreRef.current}
						loadOptions={loadOptions}
						onRowClick={(row) => row.toggleSelected()}
						setData={setTests}
						table={table}
					/>
				</div>
			</div>
			<TestInfo isOpen={isOpen} onClose={onClose} table={table} />
		</div>
	);
};
