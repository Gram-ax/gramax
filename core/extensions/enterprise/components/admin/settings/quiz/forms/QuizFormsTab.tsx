import { TableToolbarTextInput } from "@ext/enterprise/components/admin/ui-kit/table/TableToolbarTextInput";
import t from "@ext/localization/locale/translate";
import { IconButton } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";
import { InlineError } from "@ui-kit/InlineError";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";
import { QuizFormsTable } from "./QuizFormsTable";
import { QuizTypeSelect } from "./QuizTypeSelect";
import { useQuizForms } from "./useQuizForms";

interface QuizFormsTabProps {
	tabs: ReactNode;
	isHealthy: boolean;
	isLoading: boolean;
	onOpen: (articleId: number, title: string, version: string | null) => void;
}

export const QuizFormsTab = ({ tabs, isHealthy, isLoading, onOpen }: QuizFormsTabProps) => {
	const forms = useQuizForms(isHealthy);

	if (forms.status === "error")
		return (
			<InlineError
				action={{ text: t("try-again"), onClick: forms.retry }}
				title={t("enterprise.admin.quiz.forms.error")}
			/>
		);

	const toggleVersionsLabel = forms.allExpanded
		? t("enterprise.admin.quiz.forms.collapse-versions")
		: t("enterprise.admin.quiz.forms.expand-versions");

	return (
		<div className="flex flex-col flex-1 min-h-0 gap-2">
			<div className="flex flex-wrap items-center gap-2">
				{tabs}
				<TableToolbarTextInput
					className="min-w-32 flex-1"
					disabled={!isHealthy}
					onChange={(event) => forms.setSearch(event.target.value)}
					placeholder={t("enterprise.admin.quiz.forms.search")}
					startIcon={<Icon icon="search" />}
					value={forms.search}
				/>
				<QuizTypeSelect disabled={!isHealthy} onChange={forms.setType} value={forms.type} />
				<Tooltip>
					<TooltipTrigger asChild>
						<IconButton
							aria-label={toggleVersionsLabel}
							className="shrink-0"
							disabled={!isHealthy || forms.status !== "ready"}
							icon={forms.allExpanded ? "chevrons-down-up" : "chevrons-up-down"}
							onClick={forms.toggleAll}
							variant="outline"
						/>
					</TooltipTrigger>
					<TooltipContent>{toggleVersionsLabel}</TooltipContent>
				</Tooltip>
			</div>
			<QuizFormsTable
				isFiltered={forms.search.trim() !== "" || forms.type !== null}
				isLoading={isLoading || forms.status === "loading"}
				onOpen={(articleId, version) => onOpen(articleId, forms.titleOf(articleId), version)}
				onToggle={forms.toggle}
				rows={forms.rows}
			/>
		</div>
	);
};
