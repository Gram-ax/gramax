import {
	jumpToStep,
	type RunnerState,
	reconcileRunner,
	startRunner,
} from "@ext/markdown/elements/scenario/logic/runner";
import normalizeStepAttrs from "@ext/markdown/elements/scenario/model/normalizeStepAttrs";
import type { StepAttrs } from "@ext/markdown/elements/scenario/model/types";
import type { Node as ProsemirrorNode } from "@tiptap/pm/model";
import { type EditorState, Plugin, PluginKey, Selection, TextSelection, type Transaction } from "@tiptap/pm/state";

type RunnerMap = Map<number, RunnerState>;
interface RunnerMeta {
	pos: number;
	runner: RunnerState;
}

/** Which step of each scenario the editor shows, keyed by the scenario position and mapped through every edit. */
export const scenarioRunnerKey = new PluginKey<RunnerMap>("scenarioRunner");

export const getScenarioSteps = (scenario: ProsemirrorNode): StepAttrs[] =>
	scenario.content.content.map((child) => normalizeStepAttrs(child.attrs));

export const getEditorRunner = (state: EditorState, pos: number, scenario: ProsemirrorNode): RunnerState => {
	const steps = getScenarioSteps(scenario);
	const stored = scenarioRunnerKey.getState(state)?.get(pos);
	return stored ? reconcileRunner(stored, steps) : startRunner(steps);
};

export const setEditorRunner = (tr: Transaction, pos: number, runner: RunnerState): Transaction =>
	tr.setMeta(scenarioRunnerKey, { pos, runner } satisfies RunnerMeta).setMeta("addToHistory", false);

export interface StepAround {
	step: ProsemirrorNode;
	stepPos: number;
	scenario: ProsemirrorNode;
	scenarioPos: number;
}

/** The innermost step around a document position, with its scenario. */
export const findStepAround = (doc: ProsemirrorNode, pos: number): StepAround | null => {
	const Pos = doc.resolve(Math.max(0, Math.min(pos, doc.content.size)));
	for (let depth = Pos.depth; depth > 0; depth--) {
		if (Pos.node(depth).type.name !== "step" || Pos.node(depth - 1).type.name !== "scenario") continue;
		return {
			step: Pos.node(depth),
			stepPos: Pos.before(depth),
			scenario: Pos.node(depth - 1),
			scenarioPos: depth - 1 > 0 ? Pos.before(depth - 1) : 0,
		};
	}
	return null;
};

const sameStep = (a: StepAround | null, b: StepAround | null) => !!a && !!b && a.stepPos === b.stepPos;

/**
 * A selection from the step on view to a place outside it would take the hidden steps in between with it, and the
 * author would not see them go. Its far end stops at the edge of the step on view, the end the author holds.
 */
export const keepSelectionInStep = (state: EditorState): Selection | null => {
	const { selection, doc } = state;
	if (!(selection instanceof TextSelection) || selection.empty) return null;
	const headStep = findStepAround(doc, selection.head);
	const anchorStep = findStepAround(doc, selection.anchor);
	if (sameStep(headStep, anchorStep)) return null;
	const held = headStep ?? anchorStep;
	if (!held) return null;
	const loose = held === headStep ? selection.anchor : selection.head;
	const start = Selection.findFrom(doc.resolve(held.stepPos + 1), 1, true);
	const end = Selection.findFrom(doc.resolve(held.stepPos + held.step.nodeSize - 1), -1, true);
	if (!start || !end) return null;
	const edge = loose < held.stepPos ? start.from : end.to;
	return held === headStep
		? TextSelection.create(doc, edge, selection.head)
		: TextSelection.create(doc, selection.anchor, edge);
};

const createScenarioRunnerPlugin = () =>
	new Plugin<RunnerMap>({
		key: scenarioRunnerKey,
		state: {
			init: () => new Map(),
			apply(tr, value) {
				let next = value;
				if (tr.docChanged) {
					next = new Map();
					value.forEach((runner, pos) => {
						const mapped = tr.mapping.mapResult(pos, 1);
						if (!mapped.deleted) next.set(mapped.pos, runner);
					});
				}
				const meta = tr.getMeta(scenarioRunnerKey) as RunnerMeta | undefined;
				if (meta) {
					if (next === value) next = new Map(value);
					next.set(meta.pos, meta.runner);
				}
				return next;
			},
		},
		// The cursor can land in a hidden step without the author asking: undo, search, a link. Show that step then.
		appendTransaction(transactions, _oldState, state) {
			if (!transactions.some((tr) => tr.selectionSet || tr.docChanged)) return null;
			const kept = keepSelectionInStep(state);
			const tr = kept ? state.tr.setSelection(kept) : state.tr;
			const around = findStepAround(state.doc, tr.selection.head);
			if (!around) return kept ? tr : null;
			const stepId = normalizeStepAttrs(around.step.attrs).id;
			const runner = getEditorRunner(state, around.scenarioPos, around.scenario);
			if (!stepId || runner.current === stepId) return kept ? tr : null;
			const steps = getScenarioSteps(around.scenario);
			return setEditorRunner(tr, around.scenarioPos, jumpToStep(runner, steps, stepId));
		},
	});

export default createScenarioRunnerPlugin;
