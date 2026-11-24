import {
	chooseAnswer,
	goBack,
	jumpToStep,
	openStep,
	reconcileRunner,
	returnTo,
	startRunner,
} from "@ext/markdown/elements/scenario/logic/runner";
import getScenarioErrors from "@ext/markdown/elements/scenario/logic/scenarioErrors";
import scenarioFlowModel, { MISSING_PREFIX } from "@ext/markdown/elements/scenario/logic/scenarioFlowModel";
import { getPrintOrder, getReachableStepIds } from "@ext/markdown/elements/scenario/logic/scenarioGraph";
import { stepIdFromTitle, uniqueStepId } from "@ext/markdown/elements/scenario/logic/stepId";
import type { ScenarioChoice, StepAttrs } from "@ext/markdown/elements/scenario/model/types";

const step = (id: string, ...choices: [string, string][]): StepAttrs => ({
	id,
	title: id.toUpperCase(),
	choices: choices.map(([text, to]): ScenarioChoice => ({ text, to })),
});

const ids = (steps: StepAttrs[]) => steps.map((s) => s.id);

describe("Step ids", () => {
	test("An id is the lowercased title with spaces turned into dashes, Cyrillic kept", () => {
		expect(stepIdFromTitle("Тип карты")).toBe("тип-карты");
		expect(stepIdFromTitle("  Кража? Да/нет #1 ")).toBe("кража-да-нет-1");
	});

	test("A title with nothing usable still gets an id", () => {
		expect(stepIdFromTitle("!!!")).toBe("step");
		expect(stepIdFromTitle("")).toBe("step");
	});

	test("A taken id gets a number", () => {
		expect(uniqueStepId("Утеря", ["утеря", "утеря-2"])).toBe("утеря-3");
		expect(uniqueStepId("Утеря", [])).toBe("утеря");
	});
});

describe("Scenario graph", () => {
	const branching = [
		step("a", ["to b", "b"], ["to c", "c"]),
		step("b", ["to d", "d"]),
		step("c", ["to d", "d"]),
		step("d"),
	];

	test("Every step stands below the steps that lead to it, siblings in the order of choices", () => {
		expect(ids(getPrintOrder(branching))).toEqual(["a", "b", "c", "d"]);
		const shuffled = [branching[0], branching[3], branching[2], branching[1]];
		expect(ids(getPrintOrder(shuffled))).toEqual(["a", "b", "c", "d"]);
	});

	test("A step reached from two levels stands below the deeper one", () => {
		const steps = [step("a", ["to d", "d"], ["to b", "b"]), step("d"), step("b", ["to d", "d"])];
		expect(ids(getPrintOrder(steps))).toEqual(["a", "b", "d"]);
	});

	test("A loop back to an earlier step does not reorder anything", () => {
		const steps = [step("a", ["next", "b"]), step("b", ["again", "a"], ["next", "c"]), step("c")];
		expect(ids(getPrintOrder(steps))).toEqual(["a", "b", "c"]);
	});

	test("Steps nobody reaches follow in the order of the document", () => {
		const steps = [step("x"), step("a", ["to b", "b"]), step("b")];
		expect(ids(getPrintOrder(steps))).toEqual(["x", "a", "b"]);
		const steps2 = [step("a"), step("lost-1"), step("lost-2")];
		expect(ids(getPrintOrder(steps2))).toEqual(["a", "lost-1", "lost-2"]);
	});

	test("Reachable steps are those a reader gets to from the first step", () => {
		const steps = [step("a", ["to b", "b"]), step("b"), step("c", ["to a", "a"])];
		expect([...getReachableStepIds(steps)]).toEqual(["a", "b"]);
	});
});

describe("Scenario errors", () => {
	test("Each kind of error is found where it is", () => {
		const steps: StepAttrs[] = [
			{
				id: "a",
				title: "Старт",
				choices: [
					{ text: "", to: "b" },
					{ text: "Без цели", to: "" },
				],
			},
			{ id: "b", title: "старт ", choices: [{ text: "Мимо", to: "nowhere" }] },
			{ id: "c", title: "", choices: [] },
			{ id: "b", title: "Дубль id", choices: [] },
		];
		expect(getScenarioErrors(steps)).toEqual([
			{ code: "empty-choice-text", stepIndex: 0, choiceIndex: 0 },
			{ code: "choice-without-target", stepIndex: 0, choiceIndex: 1 },
			{ code: "duplicate-title", stepIndex: 1 },
			{ code: "choice-unknown-target", stepIndex: 1, choiceIndex: 0 },
			{ code: "empty-title", stepIndex: 2 },
			{ code: "unreachable-step", stepIndex: 2 },
			{ code: "duplicate-id", stepIndex: 3 },
		]);
	});

	test("A correct scenario has no errors", () => {
		expect(getScenarioErrors([step("a", ["next", "b"]), step("b", ["again", "a"])])).toEqual([]);
	});
});

describe("Running a scenario", () => {
	const steps = [step("a", ["to b", "b"], ["to c", "c"]), step("b", ["to c", "c"]), step("c")];

	test("A choice opens its step and passes the current one", () => {
		const state = chooseAnswer(startRunner(steps), steps, 0);
		expect(state).toEqual({ history: [{ stepId: "a", choice: 0 }], current: "b" });
	});

	test("A click on a passed step returns to it and drops what was passed after it", () => {
		let state = chooseAnswer(startRunner(steps), steps, 0);
		state = chooseAnswer(state, steps, 0);
		expect(state.current).toBe("c");
		expect(returnTo(state, 1)).toEqual({ history: [{ stepId: "a", choice: 0 }], current: "b" });
		expect(returnTo(state, 0)).toEqual(startRunner(steps));
		expect(returnTo(state, 2)).toBe(state);
	});

	test("Back returns to the previous step and does nothing on the first one", () => {
		let state = chooseAnswer(startRunner(steps), steps, 0);
		state = goBack(state);
		expect(state).toEqual(startRunner(steps));
		expect(goBack(state)).toBe(state);
	});

	test("A jump from the map is recorded and Back returns where the jump started", () => {
		let state = chooseAnswer(startRunner(steps), steps, 0);
		state = jumpToStep(state, steps, "c");
		expect(state.history).toEqual([
			{ stepId: "a", choice: 0 },
			{ stepId: "b", jump: true },
		]);
		expect(goBack(state).current).toBe("b");
	});

	test("A jump to a passed step returns to it", () => {
		let state = chooseAnswer(startRunner(steps), steps, 0);
		state = chooseAnswer(state, steps, 0);
		state = jumpToStep(state, steps, "a");
		expect(state).toEqual(startRunner(steps));
	});

	test("A choice without a step does nothing", () => {
		const broken = [step("a", ["nowhere", "x"])];
		const state = startRunner(broken);
		expect(chooseAnswer(state, broken, 0)).toBe(state);
	});

	test("A link to a step opens it with nothing passed", () => {
		expect(openStep(steps, "c")).toEqual({ history: [], current: "c" });
		expect(openStep(steps, "zzz")).toEqual(startRunner(steps));
	});

	test("After an edit the runner stays on steps that exist", () => {
		let state = chooseAnswer(startRunner(steps), steps, 0);
		state = chooseAnswer(state, steps, 0);
		const withoutC = steps.filter((s) => s.id !== "c");
		expect(reconcileRunner(state, withoutC)).toEqual({ history: [{ stepId: "a", choice: 0 }], current: "b" });
		const withoutB = steps.filter((s) => s.id !== "b");
		expect(reconcileRunner(state, withoutB)).toEqual({ history: [{ stepId: "a", choice: 0 }], current: "c" });
		expect(reconcileRunner(state, steps)).toBe(state);
	});
});

describe("Scenario map", () => {
	const call = [
		step("type", ["debit", "reason"], ["credit", "reason"], ["unknown", "search"], ["later", ""]),
		step("search", ["found", "reason"]),
		step("reason"),
	];
	const text = (lines: { text: string }[][]) => lines.map((line) => line.map((run) => run.text).join(""));
	const none = new Set<string>();

	test("A step is a node and the answers to one step are the labels of one line to it", () => {
		const model = scenarioFlowModel(call, { current: "type", passed: none, followed: none });
		expect(model.nodes.map((node) => node.id)).toEqual(["type", "search", "reason"]);
		const toReason = model.edges.find((edge) => edge.from === "type" && edge.to === "reason");
		expect(text(toReason.label)).toEqual(["debit", "credit"]);
		expect(model.edges).toHaveLength(3);
	});

	test("A step without a title and an answer without text are both drawn as a dash", () => {
		const untitled: StepAttrs[] = [
			{ id: "a", title: "", choices: [{ text: "", to: "b" }] },
			{ id: "b", title: "B", choices: [] },
		];
		const model = scenarioFlowModel(untitled, { current: "a", passed: none, followed: none });
		expect(text(model.nodes.find((node) => node.id === "a").label)).toEqual(["—"]);
		expect(text(model.edges[0].label)).toEqual(["—"]);
	});

	test("The current step, the passed ones and the answers followed are marked", () => {
		const model = scenarioFlowModel(call, {
			current: "reason",
			passed: new Set(["type", "search"]),
			followed: new Set(["type→search", "search→reason"]),
		});
		const paint = (id: string) => model.nodes.find((node) => node.id === id).paint;
		expect(paint("reason")).toEqual({ accent: true });
		expect(paint("type")).toEqual({ tone: "blue" });
		const followed = model.edges.filter((edge) => edge.tone === "blue").map((edge) => `${edge.from}→${edge.to}`);
		expect(followed).toEqual(["type→search", "search→reason"]);
	});

	test("An answer that leads nowhere has a dashed stub in the editor and nothing on the portal", () => {
		const portal = scenarioFlowModel(call, { current: "type", passed: none, followed: none });
		expect(portal.nodes.some((node) => node.id.startsWith(MISSING_PREFIX))).toBe(false);
		const editor = scenarioFlowModel(call, { current: "type", passed: none, followed: none, showMissing: true });
		const stub = editor.edges.find((edge) => edge.to.startsWith(MISSING_PREFIX));
		expect(text(stub.label)).toEqual(["later"]);
		expect(stub.stroke).toBe("dotted");
	});
});
