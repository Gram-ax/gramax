import { useAdminHeader } from "@ext/enterprise/components/admin/hooks/useAdminHeader";
import { Button } from "@ext/enterprise/components/admin/ui-kit/Button";
import t from "@ext/localization/locale/translate";
import type { QuizMode } from "@ext/quiz/models/types";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";
import type { FormVersion } from "../analytics/types";
import { QuizModeBadge } from "../components/QuizModeBadge";
import { DashboardFilterMenu, type FilterMenuSection, versionSection } from "./DashboardFilterMenu";
import { DashboardPeriodFilter } from "./DashboardPeriodFilter";
import type { DashboardScope } from "./useDashboardScope";

interface QuizDashboardHeaderProps {
	title: string;
	mode: QuizMode | null;
	versions: FormVersion[];
	scope: DashboardScope;
	isLoading: boolean;
	onBack: () => void;
	filters?: (FilterMenuSection | null)[];
	exportSlot?: ReactNode;
}

export const QuizDashboardHeader = ({
	title,
	mode,
	versions,
	scope,
	isLoading,
	onBack,
	filters = [],
	exportSlot,
}: QuizDashboardHeaderProps) => {
	useAdminHeader({
		hideTitlePrefix: true,
		title: (
			<div className="flex min-w-0 items-center gap-2">
				<Button
					aria-label={t("enterprise.admin.quiz.forms.back")}
					onClick={onBack}
					size="sm"
					startIcon="arrow-left"
					variant="text"
				/>
				<TextOverflowTooltip>{title}</TextOverflowTooltip>
				{mode && <QuizModeBadge mode={mode} />}
			</div>
		),
		actions: (
			<div className="flex items-center gap-2">
				<DashboardFilterMenu
					disabled={isLoading}
					sections={[
						versionSection({ versions, value: scope.version, onChange: scope.setVersion }),
						...filters,
					]}
				/>
				<DashboardPeriodFilter
					disabled={isLoading}
					firstAnswerAt={versions[0]?.firstAnswerAt ?? null}
					onChange={scope.setPeriod}
					period={scope.period}
				/>
				{exportSlot}
			</div>
		),
	});

	return null;
};
