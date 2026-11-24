import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { addDays } from "./calendar";
import type { GanttModel, GanttTask } from "./getGanttModel";
import layoutGantt, { GANTT_WIDTH, type GanttText } from "./layoutGantt";

const text: GanttText = {
	width: (value, { size }) => value.length * size * 0.6,
	day: (date) => `${date.getDate()}.${String(date.getMonth() + 1).padStart(2, "0")}`,
	month: (date) => `${date.getMonth() + 1}/${date.getFullYear()}`,
	shortMonth: (date) => String(date.getMonth() + 1),
	legend: { done: "Готово", active: "В работе", crit: "Критично", planned: "Запланировано", milestone: "Веха" },
	today: "Сегодня",
};

const task = (id: string, start: Date, days: number, extra: Partial<GanttTask> = {}): GanttTask => ({
	id,
	name: id,
	section: "",
	start,
	end: addDays(start, days),
	shownEnd: addDays(start, days),
	status: "planned",
	milestone: false,
	after: [],
	source: { line: `${id} :${id}`, start: "date", end: "duration" },
	...extra,
});

const model = (tasks: GanttTask[], extra: Partial<GanttModel> = {}): GanttModel => ({
	dateFormat: "YYYY-MM-DD",
	inclusiveEndDates: false,
	excludedDays: [],
	todayMarker: true,
	tasks,
	...extra,
});

const october = (day: number) => new Date(2026, 9, day);

const plan = (weeks: number) => model([task("a", october(5), weeks * 7)]);

// Jest hands the test its own copy of process.env, so the clock zone changes only in a separate process.
const layoutInTimeZone = (zone: string, tasks: string, today: string) =>
	JSON.parse(
		execFileSync(
			"bun",
			[
				"--eval",
				`import layoutGantt from ${JSON.stringify(join(__dirname, "layoutGantt.ts"))};
				const day = (date) => date.getDate() + "." + String(date.getMonth() + 1).padStart(2, "0");
				const text = { width: (value, font) => value.length * font.size * 0.6, day, month: day, shortMonth: day, legend: { planned: "" }, today: "" };
				const task = (id, start, end) => ({ id, name: id, section: "", start, end, shownEnd: end, status: "planned", milestone: false, after: [] });
				const layout = layoutGantt({ excludedDays: [], todayMarker: true, tasks: [${tasks}] }, text, ${today});
				console.log(JSON.stringify(layout));`,
			],
			{ env: { ...process.env, TZ: zone }, encoding: "utf8" },
		),
	);

describe("Gantt layout", () => {
	test.each([
		[5, "day"],
		[12, "week"],
		[39, "month"],
	])("a plan of %i weeks is drawn by %s", (weeks, scale) => {
		expect(layoutGantt(plan(weeks), text, october(1)).scale).toBe(scale);
	});

	test("draws an arrow for every after", () => {
		const tasks = [
			task("tz", october(1), 5),
			task("inst", october(6), 3, { after: ["tz"] }),
			task("move", october(9), 8, { after: ["inst"] }),
			task("edit", october(17), 5, { after: ["move"] }),
			task("learn", october(19), 4),
			task("go", october(22), 0, { milestone: true, after: ["edit", "learn"] }),
		];

		expect(layoutGantt(model(tasks), text, october(1)).arrows).toHaveLength(5);
	});

	test("keeps a midnight milestone and its day inside the chart", () => {
		const tasks = [task("a", october(5), 7), task("m", october(12), 0, { milestone: true })];
		const layout = layoutGantt(model(tasks), text, new Date(2026, 9, 12, 15));

		expect(layout.rows[1].milestone.x + 7).toBeLessThanOrEqual(GANTT_WIDTH);
		expect(layout.today).toBeDefined();
	});

	test("keeps a midnight milestone on the first monday clear of the names", () => {
		const tasks = [task("m", october(5), 0, { milestone: true }), task("a", october(5), 3)];
		const layout = layoutGantt(model(tasks), text, october(1));

		expect(layout.rows[0].milestone.x - 7).toBeGreaterThanOrEqual(150);
	});

	test("keeps a task that ends before it starts inside the chart", () => {
		const tasks = [task("a", october(5), 7), task("b", october(20), 0, { end: october(5), shownEnd: october(5) })];
		const layout = layoutGantt(model(tasks), text, october(1));

		expect(layout.rows[1].bar.x + layout.rows[1].bar.width).toBeLessThanOrEqual(GANTT_WIDTH);
		expect(layout.rows[1].label.text).toBe("20.10 – 20.10");
	});

	test("labels months far enough apart on a plan of years", () => {
		const layout = layoutGantt(model([task("a", october(1), 3650)]), text, october(1));
		const width = (tick: { text: string }) => text.width(tick.text, { size: 10, weight: 400 });

		expect(layout.scale).toBe("month");
		for (let index = 1; index < layout.ticks.length; index++)
			expect(layout.ticks[index].x - layout.ticks[index - 1].x).toBeGreaterThanOrEqual(
				width(layout.ticks[index - 1]),
			);
	});

	test("keeps the today pill inside the chart on the last evening of the plan", () => {
		const layout = layoutGantt(model([task("a", october(5), 7)]), text, new Date(2026, 9, 11, 22));

		expect(layout.today.pillX + layout.today.width / 2).toBeLessThanOrEqual(GANTT_WIDTH);
		expect(layout.today.x).toBeGreaterThan(layout.today.pillX);
	});

	test("cuts a long title and keeps it whole", () => {
		const title = "Очень длинный заголовок плана ".repeat(6);
		const layout = layoutGantt(model([task("a", october(5), 2)], { title }), text, october(1));

		expect(layout.title.text.endsWith("…")).toBe(true);
		expect(layout.title.fullText).toBe(title);
	});

	test("keeps the tooltip only for a cut section name", () => {
		const layout = layoutGantt(
			model([
				task("a", october(5), 2, { section: "Бэкенд" }),
				task("b", october(5), 2, { section: "Очень длинное название раздела плана" }),
			]),
			text,
			october(1),
		);

		expect(layout.sections.map((section) => section.isTruncated)).toEqual([false, true]);
	});

	test("cuts a name between characters, not inside one", () => {
		const name = "Запуск 🚀".repeat(10);
		const layout = layoutGantt(model([task("a", october(5), 2, { name })]), text, october(1));

		expect(layout.rows[0].name).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
	});

	test("skips an after that points nowhere", () => {
		const layout = layoutGantt(model([task("a", october(5), 2, { after: ["zzz"] })]), text, october(1));

		expect(layout.arrows).toEqual([]);
	});

	test.each([
		["inside the plan", october(15), true, true],
		["with the marker turned off", october(15), false, false],
		["outside the plan", october(30), true, false],
	])("draws today %s", (_, today, todayMarker, shown) => {
		const layout = layoutGantt(model([task("a", october(12), 7)], { todayMarker }), text, today);

		expect(!!layout.today).toBe(shown);
	});

	test("puts a milestone with a duration in the middle of it", () => {
		const layout = layoutGantt(model([task("m", october(1), 4, { milestone: true })]), text, october(1));
		const third = layout.ticks.find((tick) => tick.text === "3");

		expect(layout.rows[0].milestone.x).toBeCloseTo(third.x);
		expect(layout.rows[0].label.text).toBe("3.10");
	});

	test("cuts a long name and keeps it whole for the tooltip", () => {
		const name = "Очень длинное название задачи, которое не помещается в колонку";
		const layout = layoutGantt(model([task("a", october(5), 2, { name })]), text, october(1));

		expect(layout.rows[0].name.endsWith("…")).toBe(true);
		expect(text.width(layout.rows[0].name, { size: 13, weight: 400 })).toBeLessThanOrEqual(138);
		expect(layout.rows[0].fullName).toBe(name);
	});

	test("keeps the dates of a short task on the last day inside the chart", () => {
		const layout = layoutGantt(model([task("a", october(5), 6), task("b", october(11), 1)]), text, october(1));
		const label = layout.rows[1].label;
		const labelWidth = text.width(label.text, { size: 11, weight: 500 });

		expect(label.inside).toBe(false);
		expect(label.anchor === "start" ? label.x + labelWidth : label.x).toBeLessThanOrEqual(GANTT_WIDTH);
		expect(label.anchor === "end" ? label.x - labelWidth : label.x).toBeGreaterThanOrEqual(0);
	});

	test("ends the dates on the last day of the task", () => {
		const layout = layoutGantt(
			model([task("f", october(12), 7, { shownEnd: october(17), status: "done" })]),
			text,
			october(1),
		);

		expect(layout.rows[0].label.text).toBe("✓ 12.10 – 16.10");
	});

	test("gives a task of no length its start day", () => {
		const layout = layoutGantt(model([task("a", october(5), 6), task("b", october(9), 0)]), text, october(1));

		expect(layout.rows[1].label.text).toBe("9.10 – 9.10");
	});

	test("moves a month label from under the today pill", () => {
		const plan12 = model([task("a", october(5), 12 * 7)]);
		const layout = layoutGantt(plan12, text, october(12));
		const pillEnd = layout.today.x + layout.today.width / 2;

		for (const month of layout.months) {
			const end = month.x + text.width(month.text, { size: 11, weight: 600 });
			expect(end < layout.today.x - layout.today.width / 2 || month.x > pillEnd).toBe(true);
		}
		expect(layout.months.map((month) => month.text)).toContain("10/2026");
	});

	test("lists in the legend the statuses of bars and milestones alike", () => {
		const layout = layoutGantt(
			model([task("a", october(5), 2), task("m", october(9), 0, { milestone: true, status: "crit" })]),
			text,
			october(1),
		);

		expect(layout.legend.items.map((item) => item.key)).toEqual(["crit", "planned", "milestone"]);
	});

	test("draws one column per day across the autumn clock change in Berlin", () => {
		const layout = layoutInTimeZone(
			"Europe/Berlin",
			`task("a", new Date(2026, 9, 20), new Date(2026, 9, 30))`,
			"new Date(2026, 9, 1)",
		);
		const days: string[] = layout.ticks.map((tick) => tick.text);

		expect(days.filter((day) => day === "25")).toHaveLength(1);
		expect(days.slice(days.indexOf("24"), days.indexOf("24") + 3)).toEqual(["24", "25", "26"]);
	});

	test("keeps the dates of a day across the spring clock change in New York", () => {
		const layout = layoutInTimeZone(
			"America/New_York",
			`task("a", new Date(2026, 2, 8), new Date(2026, 2, 9))`,
			"new Date(2026, 2, 1)",
		);

		expect(layout.rows[0].label.text).toBe("8.03 – 8.03");
	});
});
