import withMermaid from "../withMermaid";
import editGanttTask, { type GanttEdit, getEditLock } from "./editGanttTask";
import getGanttModel from "./getGanttModel";

jest.unmock("mermaid");

const plan = (lines: string[], header = ["dateFormat YYYY-MM-DD"]) =>
	["gantt", ...header.map((line) => `    ${line}`), ...lines.map((line) => `    ${line}`)].join("\n");

const edit = async (text: string, index: number, change: GanttEdit) => {
	const model = await withMermaid((mermaid) => getGanttModel(mermaid, text));
	return editGanttTask(text, model, index, change);
};

const lineOf = async (taskLine: string, change: GanttEdit, header?: string[]) =>
	(await edit(plan([taskLine], header), 0, change)).split("\n").at(-1).trim();

describe("Gantt task edit", () => {
	test.each([
		["Анализ :tz, 2026-10-01, 5d", { kind: "move", days: 2 }, "Анализ :tz, 2026-10-03, 5d"],
		["Анализ :tz, 2026-10-01, 5d", { kind: "end", days: 2 }, "Анализ :tz, 2026-10-01, 7d"],
		["Спринт :s1, 2026-10-05, 1w", { kind: "end", days: 7 }, "Спринт :s1, 2026-10-05, 2w"],
		["Спринт :s1, 2026-10-05, 1w", { kind: "end", days: 3 }, "Спринт :s1, 2026-10-05, 10d"],
		["Этап :e1, 2026-10-01, 2026-10-10", { kind: "move", days: 2 }, "Этап :e1, 2026-10-03, 2026-10-12"],
		["Запуск :milestone, go, 2026-10-30, 0d", { kind: "move", days: 1 }, "Запуск :milestone, go, 2026-10-31, 0d"],
		["Анализ :done,  tz,   2026-10-01,  5d", { kind: "move", days: -1 }, "Анализ :done,  tz,   2026-09-30,  5d"],
		["Ремонт :2026-10-01, 9.5d", { kind: "end", days: 1 }, "Ремонт :2026-10-01, 11d"],
	] as [string, GanttEdit, string][])("rewrites %s by %o", async (line, change, expected) => {
		expect(await lineOf(line, change)).toBe(expected);
	});

	test("writes the date in the plan's own format", async () => {
		const result = await lineOf("Анализ :tz, 01.10.2026, 5d", { kind: "move", days: 2 }, ["dateFormat DD.MM.YYYY"]);

		expect(result).toBe("Анализ :tz, 03.10.2026, 5d");
	});

	test("counts workdays when the end crosses an excluded weekend", async () => {
		const result = await lineOf("Анализ :tz, 2026-10-12, 5d", { kind: "end", days: 3 }, [
			"dateFormat YYYY-MM-DD",
			"excludes weekends",
		]);

		expect(result).toBe("Анализ :tz, 2026-10-12, 6d");
	});

	test("counts a start on an excluded day the way mermaid does", async () => {
		const result = await lineOf("A :a, 2026-10-10, 2d", { kind: "end", days: 1 }, [
			"dateFormat YYYY-MM-DD",
			"excludes weekends",
		]);

		expect(result).toBe("A :a, 2026-10-10, 3d");
	});

	test("shifts an end date from what is written, not from what mermaid stretched", async () => {
		const header = ["dateFormat DD.MM.YYYY", "excludes weekends"];

		expect(await lineOf("A :a, 01.10.2026, 10.10.2026", { kind: "move", days: 1 }, header)).toBe(
			"A :a, 02.10.2026, 11.10.2026",
		);
		expect(await lineOf("A :a, 01.10.2026, 08.10.2026", { kind: "end", days: 1 }, header)).toBe(
			"A :a, 01.10.2026, 09.10.2026",
		);
	});

	test("finds a line with entity codes in the name", async () => {
		const result = await lineOf("Задача #35;1 :2026-10-01, 1d", { kind: "move", days: 1 });

		expect(result).toBe("Задача #35;1 :2026-10-02, 1d");
	});

	test("does not take a line with trailing spaces for an identical one", async () => {
		const text = plan(["R :2026-10-01, 1d  ", "R :2026-10-01, 1d"]);
		const lines = (await edit(text, 1, { kind: "move", days: 3 })).split("\n");

		expect(lines.at(-2)).toBe("    R :2026-10-01, 1d  ");
		expect(lines.at(-1)).toBe("    R :2026-10-04, 1d");
	});

	test("leaves the code as it was when the edit changes nothing in it", async () => {
		const text = plan(["A :a, 2026-10-08, 2d"], ["dateFormat YYYY-MM-DD", "excludes weekends"]);

		expect(await edit(text, 0, { kind: "end", days: 1 })).toBe(text);
	});

	test("counts excluded days past the drawn weeks", async () => {
		const result = await lineOf("A :a, 2026-10-05, 3d", { kind: "end", days: 10 }, [
			"dateFormat YYYY-MM-DD",
			"excludes weekends",
		]);

		expect(result).toBe("A :a, 2026-10-05, 10d");
	});

	test("writes an inclusive end date a day earlier", async () => {
		const result = await lineOf("Этап :e1, 2026-10-01, 2026-10-10", { kind: "end", days: 2 }, [
			"dateFormat YYYY-MM-DD",
			"inclusiveEndDates",
		]);

		expect(result).toBe("Этап :e1, 2026-10-01, 2026-10-12");
	});

	test("changes only the task's own line", async () => {
		const text = plan(["%% план на октябрь", "Анализ :tz, 2026-10-01, 5d", "%% конец", "Сборка :b1, after tz, 2d"]);
		const result = await edit(text, 0, { kind: "move", days: 2 });

		expect(result).toBe(text.replace("2026-10-01", "2026-10-03"));
	});

	test("tells two identical lines apart by their order", async () => {
		const text = plan(["Ревью :2026-10-01, 1d", "Ревью :2026-10-01, 1d"]);
		const lines = (await edit(text, 1, { kind: "move", days: 3 })).split("\n");

		expect(lines.at(-2).trim()).toBe("Ревью :2026-10-01, 1d");
		expect(lines.at(-1).trim()).toBe("Ревью :2026-10-04, 1d");
	});

	test("resizes a task that follows the previous one", async () => {
		const text = plan(["Анализ :tz, 2026-10-01, 5d", "Сборка :3d"]);
		const result = await edit(text, 1, { kind: "end", days: 1 });

		expect(result.split("\n").at(-1).trim()).toBe("Сборка :4d");
	});
});

describe("Gantt task lock", () => {
	const modelOf = (lines: string[]) => withMermaid((mermaid) => getGanttModel(mermaid, plan(lines)));

	test("holds a task after another in place and names it", async () => {
		const model = await modelOf(["Анализ :tz, 2026-10-01, 5d", "Настройка :inst, after tz, 3d"]);

		expect(getEditLock(model.tasks[1], "move")).toBe("Анализ");
		expect(getEditLock(model.tasks[1], "end")).toBeUndefined();
	});

	test("holds a task with no start of its own after the previous one", async () => {
		const model = await modelOf(["Анализ :tz, 2026-10-01, 5d", "Сборка :3d"]);

		expect(getEditLock(model.tasks[1], "move")).toBe("Анализ");
	});

	test("names the predecessor that ends last, as mermaid starts the task after it", async () => {
		const model = await modelOf(["A :a, 2026-10-01, 5d", "B :b, 2026-10-01, 2d", "C :c, after b a, 2d"]);

		expect(getEditLock(model.tasks[2], "move")).toBe("A");
	});

	test("holds a task after an id that is not in the plan", async () => {
		const model = await modelOf(["A :a, 2026-10-01, 5d", "B :b, after zz, 2d", "C :c, 2026-10-01, until zz"]);

		expect(getEditLock(model.tasks[1], "move")).toBe("zz");
		expect(getEditLock(model.tasks[2], "end")).toBe("zz");
	});

	test("holds the end that another task sets", async () => {
		const model = await modelOf(["Релиз :r1, 2026-10-20, 1d", "Подготовка :p1, 2026-10-05, until r1"]);

		expect(getEditLock(model.tasks[1], "end")).toBe("Релиз");
		expect(getEditLock(model.tasks[1], "move")).toBeUndefined();
	});

	test("does not stretch a milestone", async () => {
		const model = await modelOf(["Запуск :milestone, go, 2026-10-30, 0d"]);

		expect(getEditLock(model.tasks[0], "end")).toBe("Запуск");
		expect(getEditLock(model.tasks[0], "move")).toBeUndefined();
	});

	test("leaves the code alone when the edit is held", async () => {
		const text = plan(["Анализ :tz, 2026-10-01, 5d", "Настройка :inst, after tz, 3d"]);

		expect(await edit(text, 1, { kind: "move", days: 2 })).toBe(text);
	});
});
