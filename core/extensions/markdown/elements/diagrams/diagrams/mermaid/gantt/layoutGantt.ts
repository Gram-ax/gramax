import type { Point } from "../../kit/geometry";
import { labelSize } from "../../kit/Label";
import type { MeasureText } from "../../kit/measureText";
import { BOLD_WEIGHT, type DiagramFont, FONTS as KIT_FONTS, TITLE_BAND } from "../../kit/tokens";
import { addDays, dayKey, dayOffset, daysBetween, lastDay, startOfDay, startOfWeek } from "./calendar";
import type { GanttModel, GanttStatus, GanttTask } from "./getGanttModel";

export const GANTT_WIDTH = 760;
export const NAMES_WIDTH = 150;
export const BAR_HEIGHT = 20;
export const MILESTONE_RADIUS = 7;
export const LEGEND_SWATCH_SIZE = 10;

export const HEADER_HEIGHT = 44;
export const TODAY_PILL_TOP = 2;

const NAMES_GAP = 12;
const ROW_HEIGHT = 30;
const LEGEND_HEIGHT = 30;
const MIN_DAY_WIDTH = 16;
const MIN_WEEK_WIDTH = 40;
const LABEL_PADDING = 7;
const LABEL_GAP = 6;
const MONTH_LABEL_MIN_DAYS = 6;
const ARROW_INSET = 6;
const MONTH_LABEL_INSET = 3;
const TODAY_PILL_GAP = 4;

// Each text of a Gantt in the kit's font for its part: a task's name is a card's text, a section a group's title.
export const FONTS = {
	title: KIT_FONTS.title,
	name: KIT_FONTS.node,
	section: KIT_FONTS.group,
	month: KIT_FONTS.group,
	tick: KIT_FONTS.scale,
	label: KIT_FONTS.label,
	legend: KIT_FONTS.label,
	today: { ...KIT_FONTS.label, weight: BOLD_WEIGHT },
} as const;

export type GanttFont = DiagramFont;
export type GanttScale = "day" | "week" | "month";
export type GanttLegendKey = GanttStatus | "milestone";

export interface GanttText {
	width: MeasureText;
	day: (date: Date) => string;
	month: (date: Date) => string;
	shortMonth: (date: Date) => string;
	legend: Record<GanttLegendKey, string>;
	today: string;
}

export interface GanttLabel {
	x: number;
	text: string;
	inside: boolean;
	anchor: "start" | "end";
}

export interface GanttRow {
	y: number;
	name: string;
	fullName: string;
	status: GanttStatus;
	bar?: { x: number; width: number };
	milestone?: { x: number };
	label: GanttLabel;
}

export interface GanttLegend {
	y: number;
	items: { key: GanttLegendKey; swatchX: number; textX: number; text: string }[];
}

export interface GanttToday {
	x: number;
	pillX: number;
	width: number;
	height: number;
	text: string;
}

export interface GanttLayout {
	width: number;
	from: Date;
	dayWidth: number;
	height: number;
	scale: GanttScale;
	title?: { text: string; fullText: string; y: number };
	chart: { top: number; bottom: number };
	months: { x: number; text: string }[];
	ticks: { x: number; width: number; text: string; strong: boolean }[];
	excluded: { x: number; width: number }[];
	gridLines: number[];
	sections: { y: number; text: string; fullText: string; isTruncated: boolean }[];
	rows: GanttRow[];
	arrows: Point[][];
	today?: GanttToday;
	legend: GanttLegend;
}

interface Anchor {
	start: number;
	end: number;
	y: number;
}

const ELLIPSIS = "…";
const LEGEND_ORDER: GanttStatus[] = ["done", "active", "crit", "planned"];
const LEGEND_SWATCH_GAP = 5;
const LEGEND_ITEM_GAP = 14;
const LEGEND_TOP = 8;
const MONTH_TICK_GAP = 6;
const DAYS_IN_MONTH = 30.44;

const truncate = (text: string, maxWidth: number, font: GanttFont, measure: GanttText["width"]) => {
	if (measure(text, font) <= maxWidth) return text;
	const characters = Array.from(text);
	let end = characters.length;
	while (end > 0 && measure(characters.slice(0, end).join("") + ELLIPSIS, font) > maxWidth) end--;
	return characters.slice(0, end).join("").trimEnd() + ELLIPSIS;
};

// Mermaid sets a milestone halfway to its end, not to the end it draws.
export const milestoneDate = (task: GanttTask) => new Date((+task.start + +task.end) / 2);

const lastDayOf = (task: GanttTask) => (+task.shownEnd > +task.start ? lastDay(task.shownEnd) : startOfDay(task.start));

// A milestone at midnight is drawn on the line between two days, so it needs the day before it on the scale too.
const startDayOf = (task: GanttTask) =>
	task.milestone && +milestoneDate(task) === +startOfDay(milestoneDate(task))
		? addDays(startOfDay(task.start), -1)
		: startOfDay(task.start);

// The day after the last one the task covers: a milestone at midnight still owns its day.
const endDayOf = (task: GanttTask) => addDays(task.milestone ? startOfDay(milestoneDate(task)) : lastDayOf(task), 1);

const startOfMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1);

const nextMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth() + 1, 1);

// The finest step that fits the plan into the chart: days, then weeks, then months.
const getRange = (first: Date, end: Date, chartWidth: number) => {
	const from = startOfWeek(first);
	const to = startOfWeek(addDays(end, 6));
	const days = daysBetween(from, to);
	if (chartWidth / days >= MIN_DAY_WIDTH) return { scale: "day" as const, from, to, days };
	if ((chartWidth / days) * 7 >= MIN_WEEK_WIDTH) return { scale: "week" as const, from, to, days };

	const monthFrom = startOfMonth(first);
	const monthTo = +startOfMonth(end) === +end ? end : nextMonth(end);
	return { scale: "month" as const, from: monthFrom, to: monthTo, days: daysBetween(monthFrom, monthTo) };
};

// The today pill sits in the month row: a month label under it moves past the pill, or goes when no room is left.
const moveMonthsOffToday = (
	months: GanttLayout["months"],
	today: GanttToday,
	measure: GanttText["width"],
	width: number,
) => {
	const pillStart = today.pillX - today.width / 2 - TODAY_PILL_GAP;
	const pillEnd = today.pillX + today.width / 2 + TODAY_PILL_GAP;
	return months
		.map((month) => {
			const end = month.x + measure(month.text, FONTS.month);
			return end < pillStart || month.x > pillEnd ? month : { ...month, x: pillEnd };
		})
		.filter((month, index, moved) => {
			const limit = moved[index + 1]?.x ?? width;
			return month.x + measure(month.text, FONTS.month) <= limit;
		});
};

const layoutLegend = (model: GanttModel, text: GanttText, y: number): GanttLegend => {
	const statuses = new Set(model.tasks.map((task) => task.status));
	const keys: GanttLegendKey[] = LEGEND_ORDER.filter((status) => statuses.has(status));
	if (model.tasks.some((task) => task.milestone)) keys.push("milestone");

	let x = 0;
	const items = keys.map((key) => {
		const item = { key, swatchX: x, textX: x + LEGEND_SWATCH_SIZE + LEGEND_SWATCH_GAP, text: text.legend[key] };
		x = item.textX + text.width(item.text, FONTS.legend) + LEGEND_ITEM_GAP;
		return item;
	});
	return { y, items };
};

export const EMPTY_PLAN_WEEKS = 4;

// A plan with no tasks yet shows the weeks from today: the place its first task is dropped onto.
const getPlanSpan = (tasks: GanttTask[], today: Date) => {
	if (!tasks.length) return { first: startOfDay(today), end: addDays(startOfDay(today), 7 * EMPTY_PLAN_WEEKS) };
	return {
		first: new Date(Math.min(...tasks.map((task) => +startDayOf(task)))),
		end: new Date(Math.max(...tasks.map((task) => +endDayOf(task)))),
	};
};

const layoutGantt = (model: GanttModel, text: GanttText, today: Date, width = GANTT_WIDTH): GanttLayout => {
	const chartWidth = width - NAMES_WIDTH;
	const { first, end } = getPlanSpan(model.tasks, today);
	const { scale, from, to, days } = getRange(first, end, chartWidth);
	const dayWidth = chartWidth / days;
	const x = (date: Date) => NAMES_WIDTH + dayOffset(from, date) * dayWidth;

	const title = model.title
		? {
				text: truncate(model.title, width, FONTS.title, text.width),
				fullText: model.title,
				y: TITLE_BAND.diagram / 2,
			}
		: undefined;
	const top = title ? TITLE_BAND.diagram : 0;
	const chartTop = top + HEADER_HEIGHT;

	const months: GanttLayout["months"] = [];
	const ticks: GanttLayout["ticks"] = [];
	const gridLines: number[] = [];
	const excludedDays = new Set(model.excludedDays);
	const excluded: GanttLayout["excluded"] = [];

	if (scale === "month") {
		const averageMonth = dayWidth * DAYS_IN_MONTH;
		const labelWidth = text.width(text.shortMonth(from), FONTS.tick) + MONTH_TICK_GAP;
		const labelEvery = Math.max(1, Math.ceil(labelWidth / averageMonth));
		let index = 0;
		for (let month = from; +month < +to; month = nextMonth(month), index++) {
			const monthWidth = daysBetween(month, nextMonth(month)) * dayWidth;
			gridLines.push(x(month));
			if (index % labelEvery === 0)
				ticks.push({
					x: x(month),
					width: monthWidth * labelEvery,
					text: text.shortMonth(month),
					strong: month.getMonth() === 0,
				});
			if (+month === +from || month.getMonth() === 0)
				months.push({ x: x(month) + MONTH_LABEL_INSET, text: String(month.getFullYear()) });
		}
	} else {
		for (let day = from; +day < +to; day = addDays(day, 1)) {
			const isMonday = day.getDay() === 1;
			if (excludedDays.has(dayKey(day))) excluded.push({ x: x(day), width: dayWidth });
			if (isMonday) gridLines.push(x(day));
			if (scale === "day")
				ticks.push({ x: x(day), width: dayWidth, text: String(day.getDate()), strong: isMonday });
			else if (isMonday) ticks.push({ x: x(day), width: dayWidth * 7, text: text.day(day), strong: false });

			const monthStart = +day === +from || day.getDate() === 1;
			const daysLeft = Math.min(daysBetween(day, nextMonth(day)), daysBetween(day, to));
			if (monthStart && daysLeft >= MONTH_LABEL_MIN_DAYS)
				months.push({ x: x(day) + MONTH_LABEL_INSET, text: text.month(day) });
		}
	}

	const placeLabel = (label: string, start: number, end: number): GanttLabel => {
		const labelWidth = text.width(label, FONTS.label);
		if (labelWidth + 2 * LABEL_PADDING <= end - start)
			return { x: start + LABEL_PADDING, text: label, inside: true, anchor: "start" };
		if (end + LABEL_GAP + labelWidth <= width)
			return { x: end + LABEL_GAP, text: label, inside: false, anchor: "start" };
		return { x: start - LABEL_GAP, text: label, inside: false, anchor: "end" };
	};

	const sections: GanttLayout["sections"] = [];
	const rows: GanttRow[] = [];
	const anchors = new Map<string, Anchor>();
	let y = chartTop;
	let section: string | undefined;

	for (const task of model.tasks) {
		if (task.section !== section) {
			section = task.section;
			if (section) {
				const upper = section.toUpperCase();
				const shown = truncate(upper, NAMES_WIDTH - NAMES_GAP, FONTS.section, text.width);
				sections.push({
					y: y + TITLE_BAND.group / 2,
					text: shown,
					fullText: section,
					isTruncated: shown !== upper,
				});
				y += TITLE_BAND.group;
			}
		}

		const rowY = y + ROW_HEIGHT / 2;
		const row = {
			y: rowY,
			name: truncate(task.name, NAMES_WIDTH - NAMES_GAP, FONTS.name, text.width),
			fullName: task.name,
			status: task.status,
		};

		if (task.milestone) {
			const center = x(milestoneDate(task));
			const label = placeLabel(
				text.day(milestoneDate(task)),
				center - MILESTONE_RADIUS,
				center + MILESTONE_RADIUS,
			);
			rows.push({ ...row, milestone: { x: center }, label });
			anchors.set(task.id, { start: center - MILESTONE_RADIUS, end: center + MILESTONE_RADIUS, y: rowY });
		} else {
			const barStart = x(task.start);
			const barEnd = Math.max(x(task.shownEnd), barStart + 2);
			const dates = `${text.day(task.start)} – ${text.day(lastDayOf(task))}`;
			const label = placeLabel(task.status === "done" ? `✓ ${dates}` : dates, barStart, barEnd);
			rows.push({ ...row, bar: { x: barStart, width: barEnd - barStart }, label });
			anchors.set(task.id, { start: barStart, end: barEnd, y: rowY });
		}

		y += ROW_HEIGHT;
	}

	const arrows: Point[][] = [];
	for (const task of model.tasks) {
		const target = anchors.get(task.id);
		for (const id of task.after) {
			const source = anchors.get(id);
			if (!source) continue;
			const down = target.y > source.y;
			const startY = source.y + ((down ? 1 : -1) * BAR_HEIGHT) / 2;
			const lineX = Math.min(source.end - ARROW_INSET, target.start - ARROW_INSET - 2);
			arrows.push([
				[lineX, startY],
				[lineX, target.y],
				[target.start - 1, target.y],
			]);
		}
	}

	const chartBottom = y;
	const todaySize = labelSize([text.today], text.width, FONTS.today);
	const todayWidth = todaySize.width;
	const todayMark: GanttToday | undefined =
		model.todayMarker && +today >= +first && +today < +end
			? {
					x: x(today),
					pillX: Math.min(Math.max(x(today), NAMES_WIDTH + todayWidth / 2), width - todayWidth / 2),
					width: todayWidth,
					height: todaySize.height,
					text: text.today,
				}
			: undefined;
	const legend = model.hideLegend
		? { y: chartBottom, items: [] }
		: layoutLegend(model, text, chartBottom + LEGEND_TOP + LEGEND_HEIGHT / 2);

	return {
		width,
		from,
		dayWidth,
		height: chartBottom + (model.hideLegend ? LEGEND_TOP : LEGEND_TOP + LEGEND_HEIGHT),
		scale,
		title,
		chart: { top: chartTop, bottom: chartBottom },
		months: todayMark ? moveMonthsOffToday(months, todayMark, text.width, width) : months,
		ticks,
		excluded,
		gridLines,
		sections,
		rows,
		arrows,
		today: todayMark,
		legend,
	};
};

export default layoutGantt;
