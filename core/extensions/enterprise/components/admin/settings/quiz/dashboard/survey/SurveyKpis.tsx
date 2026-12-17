import { MetricCard } from "@ext/enterprise/components/admin/settings/metrics/components/MetricCard";
import t from "@ext/localization/locale/translate";
import { CHART_COLORS } from "@ui-kit/Chart/colors";
import type { SurveyKpis as SurveyKpisModel } from "../../analytics/surveyKpis";
import { formatDecimal, formatInt, formatPercent } from "../format";
import { MetricCards } from "../MetricCards";

const base = "enterprise.admin.quiz.dashboard.kpi";

export const SurveyKpis = ({ kpis }: { kpis: SurveyKpisModel }) => (
	<MetricCards>
		<MetricCard accentColor={CHART_COLORS.blue} label={t(`${base}.answers`)} value={formatInt(kpis.total)} />
		<MetricCard
			accentColor={CHART_COLORS.violet}
			label={t(`${base}.week`)}
			value={kpis.last7 ? formatInt(kpis.last7.count) : "—"}
		/>
		<MetricCard
			accentColor={CHART_COLORS.green}
			label={t(`${base}.per-day`)}
			value={kpis.perActiveDay === null ? "—" : formatDecimal(kpis.perActiveDay)}
		/>
		{kpis.optional && (
			<MetricCard
				accentColor={CHART_COLORS.amber}
				label={t(`${base}.optional`)}
				value={formatPercent(kpis.optional.share)}
			/>
		)}
	</MetricCards>
);
