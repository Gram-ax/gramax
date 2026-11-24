import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { addDays, countWorkdays, startOfDay } from "./calendar";
import type { GanttModel, GanttTask } from "./getGanttModel";

// Without it dayjs ignores the format and reads 08.10 as the 10th of August.
dayjs.extend(customParseFormat);

export type GanttEditKind = "move" | "end";

export interface GanttEdit {
	kind: GanttEditKind;
	days: number;
}

const TAGS = new Set(["active", "done", "crit", "milestone", "vert"]);
const DURATION = /^(\d+(?:\.\d+)?)([Mdhmswy]|ms)$/;
const DAYS_IN_WEEK = 7;

// The task whose dates hold this one in place, or nothing when the edit is allowed.
export const getEditLock = (task: GanttTask, kind: GanttEditKind) => {
	if (kind === "move") return task.source.startLockedBy;
	if (task.milestone) return task.name;
	return task.source.endLockedBy;
};

const formatDate = (date: Date, model: GanttModel) => dayjs(date).format(model.dateFormat);

const formatDuration = (written: string, days: number) => {
	const unit = DURATION.exec(written.trim())?.[2];
	return unit === "w" && days % DAYS_IN_WEEK === 0 ? `${days / DAYS_IN_WEEK}w` : `${days}d`;
};

// The end date as written, not the one mermaid draws: outside YYYY-MM-DD it stretches a written end over excluded days.
const shiftWrittenDate = (written: string, days: number, model: GanttModel) => {
	const date = dayjs(written.trim(), model.dateFormat, true);
	return date.isValid() ? formatDate(addDays(date.toDate(), days), model) : written.trim();
};

const newStart = (task: GanttTask, edit: GanttEdit, model: GanttModel) =>
	formatDate(addDays(startOfDay(task.start), edit.days), model);

const newEnd = (task: GanttTask, written: string, edit: GanttEdit, model: GanttModel) => {
	if (task.source.end === "date") return shiftWrittenDate(written, edit.days, model);
	if (edit.kind === "move") return written.trim();

	const end = addDays(task.shownEnd, edit.days);
	return formatDuration(written, countWorkdays(task.start, end, new Set(model.excludedDays)));
};

// The line's data after `:` split the way mermaid's parseData does: tags first, then end, start and end, or id,
// start and end. Only the values change; the author's spacing around them stays.
const rewriteData = (data: string, task: GanttTask, edit: GanttEdit, model: GanttModel) => {
	const parts = data.split(",");
	let first = 0;
	while (first < parts.length && TAGS.has(parts[first].trim())) first++;

	const values = parts.length - first;
	const endIndex = parts.length - 1;
	const startIndex = values >= 2 ? endIndex - 1 : -1;
	const replace = (index: number, value: string) => {
		parts[index] = parts[index].replace(parts[index].trim(), value);
	};

	if (edit.kind === "move" && startIndex >= 0) replace(startIndex, newStart(task, edit, model));
	replace(endIndex, newEnd(task, parts[endIndex], edit, model));
	return parts.join(",");
};

// A task line is its source, maybe followed by `;` and another statement.
const isTaskLine = (text: string, line: string) => text === line || text.startsWith(`${line};`);

const findLine = (lines: string[], model: GanttModel, index: number) => {
	const line = model.tasks[index].source.line.trim();
	const sameBefore = model.tasks.slice(0, index).filter((task) => task.source.line.trim() === line).length;
	let seen = 0;
	return lines.findIndex((text) => isTaskLine(text.trim(), line) && seen++ === sameBefore);
};

const editGanttTask = (text: string, model: GanttModel, index: number, edit: GanttEdit): string => {
	const task = model.tasks[index];
	if (getEditLock(task, edit.kind) || !edit.days) return text;

	const lines = text.split("\n");
	const lineIndex = findLine(lines, model, index);
	if (lineIndex < 0) return text;

	// The task text holds no colon, so the first one opens the data; mermaid ends the data before `;`.
	const line = lines[lineIndex];
	const colon = line.indexOf(":");
	const dataLength = task.source.line.length - task.source.line.indexOf(":") - 1;
	const data = line.slice(colon + 1, colon + 1 + dataLength);
	lines[lineIndex] =
		line.slice(0, colon + 1) + rewriteData(data, task, edit, model) + line.slice(colon + 1 + dataLength);
	return lines.join("\n");
};

export default editGanttTask;
