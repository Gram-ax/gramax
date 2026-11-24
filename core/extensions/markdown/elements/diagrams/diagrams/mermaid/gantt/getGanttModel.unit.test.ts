import withMermaid from "../withMermaid";

// app/test/__mocks__/mermaid.js stands in for mermaid everywhere else; the model needs the real parser.
jest.unmock("mermaid");

// jsdom has no URL.canParse, and mermaid checks `click … href` links with it.
URL.canParse ??= (url: string) => {
	try {
		return !!new URL(url);
	} catch {
		return false;
	}
};

import { dayKey } from "./calendar";
import LAUNCH_PLAN from "./fixtures/launchPlan";
import getGanttModel from "./getGanttModel";

const modelOf = (text: string) => withMermaid((mermaid) => getGanttModel(mermaid, text));

const plan = (body: string, header = "dateFormat YYYY-MM-DD") => `gantt\n    ${header}\n    ${body}`;

describe("Gantt model from mermaid", () => {
	test("reads the launch plan task by task", async () => {
		const model = await modelOf(LAUNCH_PLAN);

		expect(model.title).toBe("Запуск портала документации");
		expect(model.tasks.map((task) => [task.id, task.name, task.section, task.status, task.milestone])).toEqual([
			["tz", "Анализ и ТЗ", "Подготовка", "done", false],
			["inst", "Настройка инстансов", "Подготовка", "done", false],
			["move", "Перенос статей", "Контент", "active", false],
			["edit", "Редактура", "Контент", "planned", false],
			["learn", "Обучение авторов", "Запуск", "crit", false],
			["go", "Запуск портала", "Запуск", "planned", true],
		]);
		expect(model.tasks.map((task) => task.after)).toEqual([[], ["tz"], ["inst"], ["move"], [], ["edit", "learn"]]);
		expect(dayKey(model.tasks[2].start)).toBe("2026-10-13");
		expect(dayKey(model.tasks[2].end)).toBe("2026-10-23");
		expect(model.todayMarker).toBe(true);
	});

	test("rounds a fractional day the way mermaid does", async () => {
		const plain = await modelOf(
			plan("Задача :2026-10-03, 9.5d", "dateFormat YYYY-MM-DD\n    tickInterval 1week\n    weekday monday"),
		);
		const workdays = await modelOf(
			plan("Задача :2026-10-03, 9.5d", "dateFormat YYYY-MM-DD\n    excludes saturday,sunday"),
		);

		expect(dayKey(plain.tasks[0].end)).toBe("2026-10-13");
		expect(dayKey(workdays.tasks[0].end)).toBe("2026-10-16");
	});

	test("ends a bar on friday when the weekend after it is excluded", async () => {
		const model = await modelOf(
			plan("Пятница :f1, 2026-10-12, 5d", "dateFormat YYYY-MM-DD\n    excludes weekends"),
		);

		expect(dayKey(model.tasks[0].shownEnd)).toBe("2026-10-17");
		expect(dayKey(model.tasks[0].end)).toBe("2026-10-19");
	});

	test("marks the days mermaid skips", async () => {
		const weekend = await modelOf(
			plan("A :2026-10-12, 10d", "dateFormat YYYY-MM-DD\n    excludes weekends\n    weekend friday"),
		);
		const included = await modelOf(
			plan("A :2026-10-12, 10d", "dateFormat YYYY-MM-DD\n    excludes weekends\n    includes 2026-10-17"),
		);
		const ownFormat = await modelOf(plan("A :12.10.2026, 3d", "dateFormat DD.MM.YYYY\n    excludes 13.10.2026"));

		expect(weekend.excludedDays).toEqual(expect.arrayContaining(["2026-10-16", "2026-10-17"]));
		expect(weekend.excludedDays).not.toContain("2026-10-18");
		// before the plan too: a task dragged to the left still skips them
		expect(weekend.excludedDays).toEqual(expect.arrayContaining(["2026-10-09", "2026-10-10"]));
		expect(included.excludedDays).not.toContain("2026-10-17");
		expect(included.excludedDays).toContain("2026-10-18");
		expect(ownFormat.excludedDays).toEqual(["2026-10-13"]);
	});

	test("marks skipped days across the whole weeks the scale shows", async () => {
		const launch = await modelOf(LAUNCH_PLAN);
		const workdays = await modelOf(plan("A :2026-10-07, 2d", "dateFormat YYYY-MM-DD\n    excludes monday,tuesday"));
		const none = await modelOf(plan("A :2026-10-07, 2d"));

		expect(launch.excludedDays).toEqual(expect.arrayContaining(["2026-10-31", "2026-11-01"]));
		expect(workdays.excludedDays).toEqual(expect.arrayContaining(["2026-10-05", "2026-10-06"]));
		expect(none.excludedDays).toEqual([]);

		const reversed = await modelOf(
			plan(
				"A :a, 2026-10-01, 3d\n    B :b, 2026-10-20, 2026-10-05",
				"dateFormat YYYY-MM-DD\n    excludes weekends",
			),
		);
		expect(reversed.excludedDays).toEqual(expect.arrayContaining(["2026-10-24", "2026-10-25"]));
	});

	test("reads a duration in months as days, not minutes", async () => {
		const model = await modelOf(plan("A :a, 2026-10-01, 2M"));

		expect(dayKey(model.tasks[0].end)).toBe("2026-12-01");
	});

	test("takes the title from the frontmatter", async () => {
		const model = await modelOf(`---\ntitle: План из шапки\n---\n${plan("A :2026-10-12, 1d")}`);

		expect(model.title).toBe("План из шапки");
	});

	test.each([
		["title: 'It''s plan'", "It's plan"],
		["title: Plan # note", "Plan"],
		["title: 2026", "2026"],
	])("reads the frontmatter %s as YAML", async (line, title) => {
		const model = await modelOf(`---\n${line}\n---\n${plan("A :2026-10-12, 1d")}`);

		expect(model.title).toBe(title);
	});

	test("decodes mermaid entity codes in names", async () => {
		const model = await modelOf(plan("Задача #35;1 и #quot;кавычки#quot; :2026-10-12, 1d"));

		expect(model.tasks[0].name).toBe('Задача #1 и "кавычки"');
	});

	test("keeps the shape of a milestone apart from its colour", async () => {
		const model = await modelOf(plan("Веха :milestone, crit, m1, 2026-10-12, 0d"));

		expect(model.tasks[0]).toMatchObject({ status: "crit", milestone: true });
	});

	test("draws one arrow for a predecessor named twice", async () => {
		const model = await modelOf(plan("A :a1, 2026-10-12, 1d\n    B :b1, after a1 a1, 1d"));

		expect(model.tasks[1].after).toEqual(["a1"]);
	});

	test("keeps an after that points nowhere", async () => {
		const model = await modelOf(plan("A :a1, 2026-10-12, 1d\n    B :b1, after zzz, 1d"));

		expect(model.tasks[1].after).toEqual(["zzz"]);
	});

	test("turns the today line off", async () => {
		const model = await modelOf(plan("A :2026-10-12, 1d", "dateFormat YYYY-MM-DD\n    todayMarker off"));

		expect(model.todayMarker).toBe(false);
	});

	test.each([
		["another diagram", "flowchart LR\n    A --> B"],
		["a link", plan('A :a1, 2026-10-12, 1d\n    click a1 href "https://gram.ax"')],
		["a callback", plan("A :a1, 2026-10-12, 1d\n    click a1 call alert()")],
		["a vertical marker", plan("A :2026-10-12, 1d\n    Релиз :vert, 2026-10-12, 0d")],
		["the compact mode in the frontmatter", `---\ndisplayMode: compact\n---\n${plan("A :2026-10-12, 1d")}`],
		[
			"the compact mode in the init directive",
			`%%{init: {"gantt": {"displayMode": "compact"}}}%%\n${plan("A :2026-10-12, 1d")}`,
		],
		["hours in the date format", plan("A :2026-10-12 10:00, 1d", "dateFormat YYYY-MM-DD HH:mm")],
		["a duration in hours", plan("A :2026-10-12, 2h")],
		["no date format", "gantt\n    A :2026-10-12, 1d"],
		["no tasks", "gantt\n    dateFormat YYYY-MM-DD\n    title Пусто"],
	])("leaves %s to mermaid", async (_, text) => {
		expect(await modelOf(text)).toBeNull();
	});

	// mermaid parses it but fails computing the tasks; its own render reports the error (getMermaidDiagram.unit.test.ts)
	test("leaves a plan mermaid cannot compute to mermaid", async () => {
		expect(await modelOf("gantt\n    dateFormat YYYY-MM-DD\n    A :2026-10-12, , ,")).toBeNull();
	});
});
