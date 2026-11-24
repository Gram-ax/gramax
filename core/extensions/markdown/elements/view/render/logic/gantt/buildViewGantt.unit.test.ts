import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { dayKey } from "@ext/markdown/elements/diagrams/diagrams/mermaid/gantt/calendar";
import { getEditLock } from "@ext/markdown/elements/diagrams/diagrams/mermaid/gantt/editGanttTask";
import { type Property, PropertyTypes, type ViewRenderData, type ViewRenderGroup } from "@ext/properties/models";
import buildViewGantt, {
	formatPropertyDate,
	getViewGanttDropWrites,
	getViewGanttWrites,
	parsePropertyDate,
} from "./buildViewGantt";

const DATES = { start: "start", end: "end" };

const date = (id: string, value: string): Property => ({ id, name: id, type: PropertyTypes.date, value: [value] });

const article = (title: string, start?: string, end?: string): ViewRenderData => ({
	title,
	linkPath: `/catalog/${title}`,
	itemPath: `catalog/${title}.md`,
	resourcePath: "",
	otherProps: [...(start ? [date("start", start)] : []), ...(end ? [date("end", end)] : [])],
});

const group = (name: string | null, articles: ViewRenderData[]): ViewRenderGroup => ({ group: [name], articles });

// Jest hands the test its own copy of process.env, so the clock zone changes only in a separate process.
const parseInTimeZone = (zone: string, values: string) =>
	JSON.parse(
		execFileSync(
			"bun",
			[
				"--eval",
				`import { parsePropertyDate } from ${JSON.stringify(join(__dirname, "buildViewGantt.ts"))};
				import { dayKey } from ${JSON.stringify(join(__dirname, "../../../../diagrams/diagrams/mermaid/gantt/calendar.ts"))};
				console.log(JSON.stringify([${values}].map((value) => dayKey(parsePropertyDate(value)))));`,
			],
			{ env: { ...process.env, TZ: zone }, encoding: "utf8" },
		),
	);

describe("Gantt of a view", () => {
	test("reads a date the properties popover wrote and one typed as a day", () => {
		expect(dayKey(parsePropertyDate(new Date(2026, 9, 5).toISOString()))).toBe("2026-10-05");
		expect(dayKey(parsePropertyDate("2026-10-05"))).toBe("2026-10-05");
		expect(dayKey(parsePropertyDate("2026-10-05T00:00:00.000Z"))).toBe("2026-10-05");
		expect(dayKey(parsePropertyDate(new Date(Date.UTC(2026, 9, 5))))).toBe("2026-10-05");
		expect(parsePropertyDate("скоро")).toBeUndefined();
	});

	test("reads a day as that day west of Greenwich, where its UTC midnight is the evening before", () => {
		expect(
			parseInTimeZone(
				"America/New_York",
				'"2026-10-05", "2026-10-05T00:00:00.000Z", new Date(Date.UTC(2026, 9, 5))',
			),
		).toEqual(["2026-10-05", "2026-10-05", "2026-10-05"]);
	});

	test("writes a date the way the properties popover does", () => {
		expect(formatPropertyDate(new Date(2026, 9, 5, 15))).toBe(new Date(2026, 9, 5).toISOString());
	});

	test("draws an article from its start to its end day inclusive", () => {
		const { model } = buildViewGantt([group(null, [article("План", "2026-10-05", "2026-10-09")])], DATES, []);

		expect(dayKey(model.tasks[0].start)).toBe("2026-10-05");
		expect(dayKey(model.tasks[0].shownEnd)).toBe("2026-10-10");
		expect(model.hideLegend).toBe(true);
	});

	test("gives an article with one date a bar of that day", () => {
		const { model } = buildViewGantt(
			[group(null, [article("Только начало", "2026-10-05"), article("Только конец", undefined, "2026-10-07")])],
			DATES,
			[],
		);

		expect(model.tasks.map((task) => [dayKey(task.start), dayKey(task.shownEnd)])).toEqual([
			["2026-10-05", "2026-10-06"],
			["2026-10-07", "2026-10-08"],
		]);
	});

	test("keeps articles without dates for the «no dates» block", () => {
		const view = buildViewGantt([group(null, [article("Без дат"), article("С датой", "2026-10-05")])], DATES, []);

		expect(view.undated.map((item) => item.title)).toEqual(["Без дат"]);
		expect(view.dated.map((item) => item.title)).toEqual(["С датой"]);
	});

	test("draws an empty scale from today when no article has a date", () => {
		const { model } = buildViewGantt(
			[group(null, [article("Без дат")])],
			DATES,
			[],
			undefined,
			new Date(2026, 9, 7),
		);

		expect(model.tasks).toEqual([]);
		expect(model.excludedDays).toEqual(expect.arrayContaining(["2026-10-10", "2026-10-11"]));
	});

	test("titles the section of articles without the grouped value", () => {
		const content = [group("Бэкенд", [article("Б1", "2026-10-05")]), group(null, [article("П1", "2026-10-06")])];
		const titleOf = (item: ViewRenderGroup) => item.group[0] ?? "Пусто";

		expect(buildViewGantt(content, DATES, [], titleOf).model.tasks.map((task) => task.section)).toEqual([
			"Бэкенд",
			"Пусто",
		]);
	});

	test("draws no section when the view does not group", () => {
		const content = [{ group: null, articles: [article("Б1", "2026-10-05")] }];

		expect(buildViewGantt(content, DATES, [], () => "Пусто").model.tasks[0].section).toBe("");
	});

	test("draws a section per group and orders each by start unless the view sorts", () => {
		const content = [
			group("Бэкенд", [article("Б2", "2026-10-12"), article("Б1", "2026-10-05")]),
			group("Фронтенд", [article("Ф1", "2026-10-01")]),
		];

		expect(buildViewGantt(content, DATES, []).model.tasks.map((task) => [task.section, task.name])).toEqual([
			["Бэкенд", "Б1"],
			["Бэкенд", "Б2"],
			["Фронтенд", "Ф1"],
		]);
		expect(buildViewGantt(content, DATES, [{ id: "title" }]).model.tasks.map((task) => task.name)).toEqual([
			"Б2",
			"Б1",
			"Ф1",
		]);
	});

	test("greys the weekends of the scale", () => {
		const { model } = buildViewGantt([group(null, [article("План", "2026-10-05", "2026-10-09")])], DATES, []);

		expect(model.excludedDays).toEqual(expect.arrayContaining(["2026-10-10", "2026-10-11"]));
		expect(model.excludedDays).not.toContain("2026-10-09");
	});
});

describe("Gantt of a view, written back", () => {
	const view = buildViewGantt([group(null, [article("План", "2026-10-05", "2026-10-09")])], DATES, []);
	const [task] = view.model.tasks;
	const [item] = view.dated;

	test("moves both dates", () => {
		expect(getViewGanttWrites(task, item, DATES, { kind: "move", days: 2 })).toEqual([
			{ property: "start", value: formatPropertyDate(new Date(2026, 9, 7)) },
			{ property: "end", value: formatPropertyDate(new Date(2026, 9, 11)) },
		]);
	});

	test("stretches only the end", () => {
		expect(getViewGanttWrites(task, item, DATES, { kind: "end", days: 3 })).toEqual([
			{ property: "end", value: formatPropertyDate(new Date(2026, 9, 12)) },
		]);
	});

	test("moves only the date an article has", () => {
		const single = buildViewGantt([group(null, [article("Только начало", "2026-10-05")])], DATES, []);

		expect(getViewGanttWrites(single.model.tasks[0], single.dated[0], DATES, { kind: "move", days: 1 })).toEqual([
			{ property: "start", value: formatPropertyDate(new Date(2026, 9, 6)) },
		]);
	});

	test("stretches an article with only an end from that day", () => {
		const single = buildViewGantt([group(null, [article("Только конец", undefined, "2026-10-07")])], DATES, []);

		expect(getViewGanttWrites(single.model.tasks[0], single.dated[0], DATES, { kind: "end", days: 2 })).toEqual([
			{ property: "start", value: formatPropertyDate(new Date(2026, 9, 7)) },
			{ property: "end", value: formatPropertyDate(new Date(2026, 9, 9)) },
		]);
	});

	test("leaves the end of a bar free when its start and end are two properties", () => {
		expect(getEditLock(task, "end")).toBeUndefined();
	});

	test("locks the end of a bar whose start and end are one property, and still moves it", () => {
		const oneProperty = { start: "start", end: "start" };
		const single = buildViewGantt([group(null, [article("Срок", "2026-10-01")])], oneProperty, []);
		const [deadline] = single.model.tasks;

		expect(getEditLock(deadline, "end")).toBe("start");
		expect(getEditLock(deadline, "move")).toBeUndefined();
	});

	test("gives an article dropped on the scale that day as both dates", () => {
		const day = new Date(2026, 9, 14);

		expect(getViewGanttDropWrites(day, DATES)).toEqual([
			{ property: "start", value: formatPropertyDate(day) },
			{ property: "end", value: formatPropertyDate(day) },
		]);
	});
});
