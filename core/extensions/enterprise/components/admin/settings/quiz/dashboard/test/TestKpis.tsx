import { MetricCard } from "@ext/enterprise/components/admin/settings/metrics/components/MetricCard";
import t from "@ext/localization/locale/translate";
import { CHART_COLORS } from "@ui-kit/Chart/colors";
import { formatDuration } from "../../analytics/attemptDuration";
import { MIN_FLAGGED_PARTICIPANTS, type TestKpis as TestKpisModel } from "../../analytics/testKpis";
import { formatInt, formatPercent } from "../format";
import { MetricCards } from "../MetricCards";

const base = "enterprise.admin.quiz.dashboard.test.kpi";

export const TestKpis = ({ kpis, showDuration }: { kpis: TestKpisModel; showDuration: boolean }) => {
	const enough = kpis.participants >= MIN_FLAGGED_PARTICIPANTS;
	return (
		<MetricCards>
			<MetricCard
				accentColor={CHART_COLORS.blue}
				label={t(`${base}.participants`)}
				value={formatInt(kpis.participants)}
			/>
			<MetricCard
				accentColor={CHART_COLORS.violet}
				label={t(`${base}.avg-score`)}
				value={formatPercent(kpis.avgScore)}
			/>
			<MetricCard
				accentColor={CHART_COLORS.green}
				label={t(`${base}.pass-rate`)}
				value={formatPercent(kpis.passRate)}
			/>
			<MetricCard
				accentColor={CHART_COLORS.amber}
				label={t(`${base}.flagged`)}
				value={
					enough ? (
						<>
							{formatInt(kpis.flagged)}
							<small className="ml-1 text-xs font-normal text-muted">
								{t(`${base}.flagged-of`, { total: kpis.checkedQuestions })}
							</small>
						</>
					) : (
						"—"
					)
				}
			/>
			{showDuration && (
				<MetricCard
					accentColor={CHART_COLORS.cyan}
					label={t(`${base}.duration`)}
					value={formatDuration(kpis.medianDuration)}
				/>
			)}
		</MetricCards>
	);
};
