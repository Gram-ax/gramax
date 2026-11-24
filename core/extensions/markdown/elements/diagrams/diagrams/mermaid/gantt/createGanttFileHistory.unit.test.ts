import createGanttFileHistory, { type GanttHistoryStep } from "./createGanttFileHistory";

type GanttFileHistory = ReturnType<typeof createGanttFileHistory>;

const take = (history: GanttFileHistory, current: string, direction: GanttHistoryStep) => {
	const step = history.step(current, direction);
	step?.commit();
	return step?.text;
};

describe("Gantt file history", () => {
	test("undoes and redoes drags one by one", () => {
		const history = createGanttFileHistory();
		history.record("v1", "v2");
		history.record("v2", "v3");

		expect(take(history, "v3", "undo")).toBe("v2");
		expect(take(history, "v2", "undo")).toBe("v1");
		expect(take(history, "v1", "undo")).toBeUndefined();
		expect(take(history, "v1", "redo")).toBe("v2");
	});

	test("tells whether there is a step to take", () => {
		const history = createGanttFileHistory();
		expect(history.canStep("undo")).toBe(false);

		history.record("v1", "v2");
		expect(history.canStep("undo")).toBe(true);
		expect(history.canStep("redo")).toBe(false);
	});

	test("forgets the drags once the file was edited elsewhere", () => {
		const history = createGanttFileHistory();
		history.record("v1", "v2");

		expect(take(history, "edited in the code window", "undo")).toBeUndefined();
		expect(take(history, "v2", "undo")).toBeUndefined();
	});

	test("drops the redo after a new drag", () => {
		const history = createGanttFileHistory();
		history.record("v1", "v2");
		take(history, "v2", "undo");
		history.record("v1", "v3");

		expect(take(history, "v3", "redo")).toBeUndefined();
		expect(take(history, "v3", "undo")).toBe("v1");
	});

	test("stays where the file is when the write of a step failed", () => {
		const history = createGanttFileHistory();
		history.record("v1", "v2");

		expect(history.step("v2", "undo")?.text).toBe("v1");
		expect(take(history, "v2", "undo")).toBe("v1");
	});
});
