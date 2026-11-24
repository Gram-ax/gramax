import {
	getEditorRunner,
	getScenarioSteps,
	setEditorRunner,
} from "@ext/markdown/elements/scenario/edit/logic/scenarioRunnerPlugin";
import { chooseAnswer, type RunnerState } from "@ext/markdown/elements/scenario/logic/runner";
import { uniqueStepId } from "@ext/markdown/elements/scenario/logic/stepId";
import normalizeStepAttrs from "@ext/markdown/elements/scenario/model/normalizeStepAttrs";
import type { StepAttrs } from "@ext/markdown/elements/scenario/model/types";
import type { Editor } from "@tiptap/core";
import type { Node as ProsemirrorNode, Schema } from "@tiptap/pm/model";
import { type EditorState, Selection, type Transaction } from "@tiptap/pm/state";

/** Step ids are anchors of the article, so a new one must not repeat any step of any scenario in it. */
export const getArticleStepIds = (doc: ProsemirrorNode): string[] => {
	const ids: string[] = [];
	doc.descendants((node) => {
		if (node.type.name === "step" && node.attrs.id) ids.push(node.attrs.id);
		return true;
	});
	return ids;
};

export const createStepNode = (schema: Schema, attrs: StepAttrs) =>
	schema.nodes.step.create(attrs, schema.nodes.paragraph.create());

export const newStepAttrs = (doc: ProsemirrorNode, title: string): StepAttrs => ({
	id: uniqueStepId(title, getArticleStepIds(doc)),
	title,
	choices: [],
});

export const scenarioAt = (editor: Editor, scenarioPos: number): ProsemirrorNode | null => {
	const node = editor.state.doc.nodeAt(scenarioPos);
	return node?.type.name === "scenario" ? node : null;
};

/** The position of a step of the scenario; the first one wins when two steps share an id, as everywhere else. */
export const stepPosById = (doc: ProsemirrorNode, scenarioPos: number, stepId: string): number | null => {
	const scenario = doc.nodeAt(scenarioPos);
	if (scenario?.type.name !== "scenario") return null;
	let found: number | null = null;
	scenario.forEach((child, offset) => {
		if (found === null && child.attrs.id === stepId) found = scenarioPos + 1 + offset;
	});
	return found;
};

// A cursor left in a step that gets hidden would bring that step back on the next arrow key; take it to the step shown.
const takeCursorTo = (tr: Transaction, scenarioPos: number, stepId: string): Transaction => {
	const scenario = tr.doc.nodeAt(scenarioPos);
	const { head } = tr.selection;
	if (!scenario || head <= scenarioPos || head >= scenarioPos + scenario.nodeSize) return tr;
	const stepPos = stepPosById(tr.doc, scenarioPos, stepId);
	if (stepPos === null) return tr;
	if (head > stepPos && head < stepPos + tr.doc.nodeAt(stepPos).nodeSize) return tr;
	return tr.setSelection(Selection.near(tr.doc.resolve(stepPos + 1)));
};

/** Show the step the runner is on; the cursor in the scenario goes along. */
export const showRunner = (editor: Editor, scenarioPos: number, runner: RunnerState) => {
	editor.view.dispatch(
		takeCursorTo(setEditorRunner(editor.state.tr, scenarioPos, runner), scenarioPos, runner.current),
	);
};

/** Follow a choice of the step on view, as the reader does: the step goes to the history with the answer. */
export const followChoice = (editor: Editor, scenarioPos: number, stepId: string, choiceIndex: number) => {
	const scenario = scenarioAt(editor, scenarioPos);
	if (!scenario) return;
	const runner = getEditorRunner(editor.state, scenarioPos, scenario);
	if (runner.current !== stepId) return;
	const next = chooseAnswer(runner, getScenarioSteps(scenario), choiceIndex);
	if (next !== runner) showRunner(editor, scenarioPos, next);
};

const stepWithScenario = (state: EditorState, stepPos: number) => {
	const step = state.doc.nodeAt(stepPos);
	if (step?.type.name !== "step") return null;
	const Pos = state.doc.resolve(stepPos);
	if (Pos.depth < 1 || Pos.parent.type.name !== "scenario") return null;
	return { step, scenario: Pos.parent, scenarioPos: Pos.before(Pos.depth) };
};

/** Add a step at the end of the scenario, titled as asked, and lead the choice to it, in one undoable edit. */
export const createStepForChoice = (
	state: EditorState,
	stepPos: number,
	choiceIndex: number,
	title: string,
): Transaction | null => {
	const found = stepWithScenario(state, stepPos);
	if (!found) return null;
	const attrs = newStepAttrs(state.doc, title);
	const choices = normalizeStepAttrs(found.step.attrs).choices.map((choice, index) =>
		index === choiceIndex ? { ...choice, to: attrs.id } : choice,
	);
	return state.tr
		.insert(found.scenarioPos + found.scenario.nodeSize - 1, createStepNode(state.schema, attrs))
		.setNodeAttribute(stepPos, "choices", choices);
};

/** Delete a step; the last step takes its scenario with it. */
export const deleteStep = (state: EditorState, stepPos: number): Transaction | null => {
	const found = stepWithScenario(state, stepPos);
	if (!found) return null;
	if (found.scenario.childCount > 1) return state.tr.delete(stepPos, stepPos + found.step.nodeSize);
	return state.tr.delete(found.scenarioPos, found.scenarioPos + found.scenario.nodeSize);
};
