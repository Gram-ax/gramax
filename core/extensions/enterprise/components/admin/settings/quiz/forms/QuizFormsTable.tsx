import { cn } from "@core-ui/utils/cn";
import { TableLoadingRow } from "@ext/enterprise/components/admin/ui-kit/table/TableLoadingRow";
import t from "@ext/localization/locale/translate";
import { SettingsEmptyState } from "@ext/settings/components/shared";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ui-kit/Table";
import type { QuizFormRowItem } from "./formRows";
import { QuizFormRow } from "./QuizFormRow";

interface QuizFormsTableProps {
	rows: QuizFormRowItem[];
	isFiltered?: boolean;
	isLoading?: boolean;
	onToggle: (articleId: number) => void;
	onOpen: (articleId: number, version: string | null) => void;
}

const COLUMN_COUNT = 9;
const HEAD = "whitespace-nowrap";
const HEAD_NUMBER = "whitespace-nowrap text-right";

const QuizFormsEmptyState = ({ isFiltered }: { isFiltered: boolean }) => {
	const key = isFiltered ? "settings-empty.quiz-filtered" : "settings-empty.quiz-forms";
	return (
		<SettingsEmptyState
			description={t(`${key}.description`)}
			icon={isFiltered ? "filter" : "graduation-cap"}
			opticalCenter={false}
			title={t(`${key}.title`)}
		/>
	);
};

export const QuizFormsTable = ({
	rows,
	isFiltered = false,
	isLoading = false,
	onToggle,
	onOpen,
}: QuizFormsTableProps) => (
	<Table
		className={rows.length || isLoading ? undefined : "h-full"}
		containerClassName="min-h-0 flex-1 overflow-auto"
		style={{ minWidth: "62rem" }}
	>
		<TableHeader sticky>
			<TableRow>
				<TableHead className="w-10" />
				<TableHead className={cn(HEAD, "w-full")}>{t("enterprise.admin.quiz.forms.columns.title")}</TableHead>
				<TableHead className={HEAD}>{t("enterprise.admin.quiz.forms.columns.type")}</TableHead>
				<TableHead className={HEAD_NUMBER}>{t("enterprise.admin.quiz.forms.columns.questions")}</TableHead>
				<TableHead className={HEAD_NUMBER}>{t("enterprise.admin.quiz.forms.columns.answers")}</TableHead>
				<TableHead className={HEAD_NUMBER}>{t("enterprise.admin.quiz.forms.columns.participants")}</TableHead>
				<TableHead className={HEAD}>{t("enterprise.admin.quiz.forms.columns.result")}</TableHead>
				<TableHead className={HEAD}>{t("enterprise.admin.quiz.forms.columns.last-answer")}</TableHead>
				<TableHead className="w-8" />
			</TableRow>
		</TableHeader>
		<TableBody>
			{isLoading ? (
				<TableLoadingRow colSpan={COLUMN_COUNT} />
			) : rows.length ? (
				rows.map((item) => <QuizFormRow item={item} key={item.key} onOpen={onOpen} onToggle={onToggle} />)
			) : (
				<TableRow className="hover:bg-transparent">
					<TableCell className="h-full p-0 text-center" colSpan={COLUMN_COUNT}>
						<QuizFormsEmptyState isFiltered={isFiltered} />
					</TableCell>
				</TableRow>
			)}
		</TableBody>
	</Table>
);
