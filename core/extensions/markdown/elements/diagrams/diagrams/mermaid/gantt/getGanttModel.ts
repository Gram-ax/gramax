import dayjs from "dayjs";
import advancedFormat from "dayjs/plugin/advancedFormat";
import isoWeek from "dayjs/plugin/isoWeek";
import type { Mermaid } from "mermaid";
import { decodeEntities, encodeEntities } from "../native/entities";
import type { NativeDiagramSource } from "../native/NativeDiagram";
import readNativeDiagram from "../native/readNativeDiagram";
import { addDays, dayKey, startOfWeek } from "./calendar";

// `isInvalidDate` formats the day with the plugins mermaid extends its own dayjs with.
dayjs.extend(isoWeek);
dayjs.extend(advancedFormat);

export type GanttStatus = "crit" | "active" | "done" | "planned";

// The task's line in the code without its indent, and what fixes its start and end.
export interface GanttTaskSource {
	line: string;
	start: "date" | "after" | "previous";
	end: "duration" | "date" | "until";
	startLockedBy?: string;
	endLockedBy?: string;
}

export interface GanttTask {
	id: string;
	name: string;
	section: string;
	start: Date;
	end: Date;
	shownEnd: Date;
	status: GanttStatus;
	milestone: boolean;
	after: string[];
	source: GanttTaskSource;
}

export interface GanttModel {
	title?: string;
	hideLegend?: boolean;
	dateFormat: string;
	inclusiveEndDates: boolean;
	excludedDays: string[];
	todayMarker: boolean;
	tasks: GanttTask[];
}

interface MermaidGanttTask {
	id: string;
	task: string;
	section: string;
	startTime: Date;
	endTime: Date;
	renderEndTime?: Date | null;
	classes: string[];
	active?: boolean;
	done?: boolean;
	crit?: boolean;
	milestone?: boolean;
	vert?: boolean;
	raw: { data: string; startTime: { type: string; startData?: string; id?: string }; endTime: { data: string } };
}

interface GanttDb {
	getConfig: () => { displayMode?: string } | undefined;
	getDisplayMode: () => string;
	getDiagramTitle: () => string;
	getDateFormat: () => string;
	endDatesAreInclusive: () => boolean;
	getExcludes: () => string[];
	getIncludes: () => string[];
	getTodayMarker: () => string;
	getLinks: () => Map<string, string>;
	getTasks: () => MermaidGanttTask[];
	isInvalidDate: (date: dayjs.Dayjs, dateFormat: string, excludes: string[], includes: string[]) => boolean;
}

const MAYBE_GANTT = /^\s*gantt\b/m;
const SUB_DAY_FORMAT = /[HhmsSAaXx]/;
const SUB_DAY_DURATION = /^\s*\d+(\.\d+)?\s*(ms|s|m|h)\s*$/;
const DURATION = /^\d+(\.\d+)?([Mdhmswy]|ms)$/;
const UNTIL = /^until\s+/i;
const EXCLUDED_HORIZON_DAYS = 366;

const getStatus = (task: MermaidGanttTask): GanttStatus => {
	if (task.crit) return "crit";
	if (task.active) return "active";
	if (task.done) return "done";
	return "planned";
};

const getAfter = (task: MermaidGanttTask) => {
	const startData = task.raw.startTime.startData?.trim() ?? "";
	return /^after\s/i.test(startData) ? [...new Set(startData.split(/\s+/).slice(1))] : [];
};

// Plans the Gantt does not draw stay with Mermaid: links and markers it would lose, hours on a day scale,
// and dates without `dateFormat`, which mermaid reads as UTC midnight.
const isDrawnByMermaid = (db: GanttDb, tasks: MermaidGanttTask[]) => {
	const dateFormat = db.getDateFormat();
	return (
		!tasks.length ||
		!dateFormat ||
		SUB_DAY_FORMAT.test(dateFormat) ||
		db.getLinks().size > 0 ||
		(db.getConfig()?.displayMode || db.getDisplayMode()) === "compact" ||
		tasks.some(
			(task) =>
				task.vert || task.classes.includes("clickable") || SUB_DAY_DURATION.test(task.raw.endTime.data ?? ""),
		)
	);
};

// Every day the scale can show: whole weeks around the plan.
const getExcludedDays = (db: GanttDb, tasks: GanttTask[]) => {
	const excludes = db.getExcludes().filter(Boolean);
	if (!excludes.length) return [];

	// A year on both sides of the plan: a task dragged beyond the drawn weeks still counts workdays.
	const first = startOfWeek(addDays(new Date(Math.min(...tasks.map((task) => +task.start))), -EXCLUDED_HORIZON_DAYS));
	const last = addDays(
		new Date(Math.max(...tasks.map((task) => Math.max(+task.start, +task.end)))),
		EXCLUDED_HORIZON_DAYS,
	);
	const dateFormat = db.getDateFormat();
	const includes = db.getIncludes();
	const days: string[] = [];

	for (let day = first; +day < +last; day = addDays(day, 1))
		if (db.isInvalidDate(dayjs(day), dateFormat, excludes, includes)) days.push(dayKey(day));

	return days;
};

// Mermaid starts a task after the latest end among `after` ids and ends it at the earliest start among `until` ids.
const lockingTask = (ids: string[], tasks: Map<string, MermaidGanttTask>, pick: "latestEnd" | "earliestStart") =>
	ids
		.map((id) => tasks.get(id))
		.filter(Boolean)
		.reduce<MermaidGanttTask | undefined>((best, task) => {
			if (!best) return task;
			return pick === "latestEnd"
				? +task.endTime > +best.endTime
					? task
					: best
				: +task.startTime < +best.startTime
					? task
					: best;
		}, undefined);

const untilIds = (endData: string) => endData.replace(UNTIL, "").split(/\s+/);

const getSource = (task: MermaidGanttTask, tasks: Map<string, MermaidGanttTask>): GanttTaskSource => {
	const after = getAfter(task);
	// A missing id still holds the date: mermaid puts such a task on today, and a drop would write over the `after`.
	const nameOf = (found: MermaidGanttTask | undefined, ids: string[]) =>
		found ? decodeEntities(found.task.trim()) : ids[0];
	const endData = task.raw.endTime.data.trim();
	const start = task.raw.startTime.type === "prevTaskEnd" ? "previous" : after.length ? "after" : "date";
	const end = UNTIL.test(endData) ? "until" : DURATION.test(endData) ? "duration" : "date";
	return {
		line: encodeEntities(task.task + task.raw.data),
		start,
		end,
		startLockedBy:
			start === "previous"
				? nameOf(tasks.get(task.raw.startTime.id), [task.raw.startTime.id])
				: start === "after"
					? nameOf(lockingTask(after, tasks, "latestEnd"), after)
					: undefined,
		endLockedBy:
			end === "until"
				? nameOf(lockingTask(untilIds(endData), tasks, "earliestStart"), untilIds(endData))
				: undefined,
	};
};

const toGanttTask = (task: MermaidGanttTask, tasks: Map<string, MermaidGanttTask>): GanttTask => ({
	id: task.id,
	name: decodeEntities(task.task.trim()),
	section: decodeEntities(task.section ?? ""),
	start: task.startTime,
	end: task.endTime,
	shownEnd: task.renderEndTime || task.endTime,
	status: getStatus(task),
	milestone: !!task.milestone,
	after: getAfter(task),
	source: getSource(task, tasks),
});

export const readGanttModel = ({ diagram }: NativeDiagramSource): GanttModel | null => {
	const db = diagram.db as unknown as GanttDb;
	const mermaidTasks = db.getTasks();
	if (isDrawnByMermaid(db, mermaidTasks)) return null;

	const byId = new Map(mermaidTasks.map((task) => [task.id, task]));
	const tasks = mermaidTasks.map((task) => toGanttTask(task, byId));
	return {
		title: decodeEntities(db.getDiagramTitle() ?? "") || undefined,
		dateFormat: db.getDateFormat().trim(),
		inclusiveEndDates: db.endDatesAreInclusive(),
		excludedDays: getExcludedDays(db, tasks),
		todayMarker: db.getTodayMarker().trim() !== "off",
		tasks,
	};
};

const GANTT_READER = { type: "gantt", getModel: readGanttModel };

// Call inside `withMermaid`: the database is shared and read right after the parse.
const getGanttModel = async (mermaid: Mermaid, text: string): Promise<GanttModel | null> => {
	if (!MAYBE_GANTT.test(text)) return null;
	return (await readNativeDiagram(mermaid, text, [GANTT_READER]))?.model ?? null;
};

export default getGanttModel;
