import {
	addDays,
	dayKey,
	lastDay,
	startOfDay,
	startOfWeek,
} from "@ext/markdown/elements/diagrams/diagrams/mermaid/gantt/calendar";
import type { GanttEdit } from "@ext/markdown/elements/diagrams/diagrams/mermaid/gantt/editGanttTask";
import type { GanttModel, GanttTask } from "@ext/markdown/elements/diagrams/diagrams/mermaid/gantt/getGanttModel";
import { EMPTY_PLAN_WEEKS } from "@ext/markdown/elements/diagrams/diagrams/mermaid/gantt/layoutGantt";
import type { PropertyValue, ViewRenderData, ViewRenderGroup } from "@ext/properties/models";

const DAY_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const UTC_MIDNIGHT = /^(\d{4})-(\d{2})-(\d{2})T00:00:00(\.000)?Z$/;
const WEEKEND = new Set([0, 6]);

export interface ViewGanttDates {
	start: string;
	end: string;
}

export interface ViewGantt {
	model: GanttModel;
	dated: ViewRenderData[];
	undated: ViewRenderData[];
}

// A date the properties popover wrote is a local midnight as an ISO instant; a date imported or typed into the
// frontmatter is a calendar day, and YAML hands it over as midnight UTC. Both mean a day, not an instant.
export const parsePropertyDate = (value: unknown): Date | undefined => {
	const text = value instanceof Date ? value.toISOString() : typeof value === "string" ? value.trim() : "";
	const day = DAY_ONLY.exec(text) ?? UTC_MIDNIGHT.exec(text);
	if (day) return new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]));
	const date = new Date(text);
	return text && !Number.isNaN(+date) ? startOfDay(date) : undefined;
};

// The properties popover's own form, so a value written here looks the same as one set by hand.
export const formatPropertyDate = (date: Date) => startOfDay(date).toISOString();

const valueOf = (article: ViewRenderData, propertyId: string) =>
	article.otherProps.find((property) => property.id === propertyId)?.value?.[0];

export const getArticleDates = (article: ViewRenderData, dates: ViewGanttDates) => ({
	start: parsePropertyDate(valueOf(article, dates.start)),
	end: parsePropertyDate(valueOf(article, dates.end)),
});

type GroupTitle = (group: ViewRenderGroup) => string;

const flatten = (
	groups: ViewRenderGroup[],
	titleOf: GroupTitle,
	section?: string,
): { section: string; article: ViewRenderData }[] =>
	groups.flatMap((group) => {
		const name = section ?? (group.group?.length ? titleOf(group) : "");
		if (group.subgroups?.length) return flatten(group.subgroups, titleOf, name);
		return group.articles.map((article) => ({ section: name, article }));
	});

const weekendsAround = (tasks: GanttTask[], today: Date) => {
	const starts = tasks.length ? tasks.map((task) => +task.start) : [+today];
	const ends = tasks.length ? tasks.map((task) => +task.end) : [+addDays(today, 7 * EMPTY_PLAN_WEEKS)];
	const first = startOfWeek(new Date(Math.min(...starts)));
	const last = addDays(new Date(Math.max(...ends)), 7);
	const days: string[] = [];
	for (let day = first; +day < +last; day = addDays(day, 1)) if (WEEKEND.has(day.getDay())) days.push(dayKey(day));
	return days;
};

// One article is one bar from its start to its end day inclusive; with one date it is a bar of that day.
const toTask = (article: ViewRenderData, section: string, start: Date, end: Date, endLockedBy?: string): GanttTask => ({
	id: article.itemPath,
	name: article.title,
	section,
	start,
	end: addDays(end, 1),
	shownEnd: addDays(end, 1),
	status: "planned",
	milestone: false,
	after: [],
	source: { line: "", start: "date", end: "date", endLockedBy },
});

const buildViewGantt = (
	content: ViewRenderGroup[],
	dates: ViewGanttDates,
	orderby: PropertyValue[],
	titleOf: GroupTitle = (group) => group.group?.[0] ?? "",
	today = new Date(),
): ViewGantt => {
	const rows = flatten(content, titleOf).map(({ section, article }) => ({
		section,
		article,
		...getArticleDates(article, dates),
	}));
	const dated = rows.filter((row) => row.start || row.end);
	// Without a sort of its own the view keeps its sections and orders each by start.
	if (!orderby.length) {
		const sections = [...new Set(dated.map((row) => row.section))];
		dated.sort(
			(a, b) =>
				sections.indexOf(a.section) - sections.indexOf(b.section) || +(a.start ?? a.end) - +(b.start ?? b.end),
		);
	}

	// One property for both dates holds one day: stretching a bar would move its start as well.
	const endLockedBy = dates.start === dates.end ? dates.end : undefined;
	const tasks = dated.map(({ article, section, start, end }) => {
		const first = start ?? end;
		const last = end && start && +end >= +start ? end : first;
		return toTask(article, section, first, last, endLockedBy);
	});

	return {
		model: {
			dateFormat: "YYYY-MM-DD",
			inclusiveEndDates: false,
			hideLegend: true,
			excludedDays: weekendsAround(tasks, startOfDay(today)),
			todayMarker: true,
			tasks,
		},
		dated: dated.map((row) => row.article),
		undated: rows.filter((row) => !row.start && !row.end).map((row) => row.article),
	};
};

// The property values a drag writes: a move shifts the dates the article has, the right edge sets its end.
export const getViewGanttWrites = (
	task: GanttTask,
	article: ViewRenderData,
	dates: ViewGanttDates,
	edit: GanttEdit,
) => {
	const written = getArticleDates(article, dates);
	const last = lastDay(task.shownEnd);
	if (edit.kind === "end") {
		const end = { property: dates.end, value: formatPropertyDate(addDays(last, edit.days)) };
		// A bar drawn from its end date alone keeps its first day when stretched, so that day becomes its start.
		return written.start ? [end] : [{ property: dates.start, value: formatPropertyDate(task.start) }, end];
	}

	const writes: { property: string; value: string }[] = [];
	if (written.start)
		writes.push({ property: dates.start, value: formatPropertyDate(addDays(task.start, edit.days)) });
	if (written.end) writes.push({ property: dates.end, value: formatPropertyDate(addDays(last, edit.days)) });
	return writes;
};

// An article dropped from «no dates» onto the scale gets that day as both its start and its end.
export const getViewGanttDropWrites = (day: Date, dates: ViewGanttDates) => [
	{ property: dates.start, value: formatPropertyDate(day) },
	{ property: dates.end, value: formatPropertyDate(day) },
];

export default buildViewGantt;
