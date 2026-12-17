import t from "@ext/localization/locale/translate";
import { CHART_COLORS } from "@ui-kit/Chart/colors";
import type { LineGroup } from "../../analytics/lineGroups";

export const groupTitle = (group: LineGroup): string => {
	if (group.kind === "option") return group.title;
	if (group.kind === "other") return t("enterprise.admin.quiz.dashboard.chart.other", { n: group.hidden });
	return group.skippable
		? t("enterprise.admin.quiz.dashboard.chart.not-seen")
		: t("enterprise.admin.quiz.dashboard.chart.no-answer");
};

const optionColors = [
	CHART_COLORS.blue,
	CHART_COLORS.violet,
	CHART_COLORS.green,
	CHART_COLORS.amber,
	CHART_COLORS.pink,
	CHART_COLORS.cyan,
];

export const groupColor = (group: LineGroup, index: number): string =>
	group.kind === "none" ? CHART_COLORS.gray : group.kind === "other" ? CHART_COLORS.cyan : optionColors[index];
