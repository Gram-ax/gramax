import t from "@ext/localization/locale/translate";
import { DropdownMenuItem, DropdownMenuLabel } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import type { FilterMenuSection } from "../DashboardFilterMenu";
import type { ActiveFilter } from "./useSurveyDashboard";

const base = "enterprise.admin.quiz.dashboard.filter";

export const answerFiltersSection = (
	filters: ActiveFilter[],
	onRemove: (questionId: string, answerId: string) => void,
	onClear: () => void,
): FilterMenuSection | null =>
	filters.length
		? {
				key: "answers",
				isActive: true,
				content: (
					<>
						<DropdownMenuLabel>{t(`${base}.answers`)}</DropdownMenuLabel>
						{filters.map((filter) => (
							<DropdownMenuItem
								aria-label={t(`${base}.remove`)}
								key={`${filter.questionId}:${filter.answerId}`}
								onSelect={(event) => {
									event.preventDefault();
									onRemove(filter.questionId, filter.answerId);
								}}
							>
								<TextOverflowTooltip className="min-w-0 flex-1">
									{t(`${base}.chip`, { question: filter.questionTitle, answer: filter.answerTitle })}
								</TextOverflowTooltip>
								<Icon icon="x" />
							</DropdownMenuItem>
						))}
						<DropdownMenuItem onSelect={onClear}>{t(`${base}.clear`)}</DropdownMenuItem>
					</>
				),
			}
		: null;
