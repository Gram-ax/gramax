import DateUtils from "@core-ui/utils/dateUtils";
import t from "@ext/localization/locale/translate";
import ReactDOMServer from "react-dom/server";
import createMeasureText from "../../kit/measureText";
import GanttSvg from "./GanttSvg";
import type { GanttModel } from "./getGanttModel";
import layoutGantt, { type GanttText } from "./layoutGantt";

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const formatDate = (date: Date, options: Intl.DateTimeFormatOptions) => DateUtils.formatDate(date, options);

export const formatGanttDay = (date: Date) => formatDate(date, { day: "numeric", month: "2-digit" });

export const getGanttText = (): GanttText => ({
	width: createMeasureText(),
	day: formatGanttDay,
	month: (date) => `${capitalize(formatDate(date, { month: "long" }))} ${formatDate(date, { year: "numeric" })}`,
	shortMonth: (date) => capitalize(formatDate(date, { month: "short" }).replace(/\.$/, "")),
	legend: {
		done: t("diagram.gantt.done"),
		active: t("diagram.gantt.active"),
		crit: t("diagram.gantt.crit"),
		planned: t("diagram.gantt.planned"),
		milestone: t("diagram.gantt.milestone"),
	},
	today: t("diagram.gantt.today"),
});

const renderGanttSvg = (model: GanttModel) =>
	ReactDOMServer.renderToStaticMarkup(
		<GanttSvg layout={layoutGantt(model, getGanttText(), new Date())} model={model} />,
	);

export default renderGanttSvg;
