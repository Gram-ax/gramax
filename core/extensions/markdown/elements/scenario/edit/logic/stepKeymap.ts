import { findStepAround } from "@ext/markdown/elements/scenario/edit/logic/scenarioRunnerPlugin";
import type { Editor } from "@tiptap/core";
import { Selection, TextSelection } from "@tiptap/pm/state";

type Direction = "up" | "down" | "left" | "right";

/**
 * The editor shows one step, but the document holds them all: a cursor moving past the first or last line of the step
 * would walk into a hidden one. It jumps over the whole scenario instead, to the text before or after it.
 */
export const stopAtStepEdge = (editor: Editor, direction: Direction): boolean => {
	const { state, view } = editor;
	const { selection } = state;
	if (!selection.empty) return false;
	const around = findStepAround(state.doc, selection.head);
	if (!around) return false;
	const backward = direction === "up" || direction === "left";
	const edgeOfStep = backward
		? Selection.findFrom(state.doc.resolve(around.stepPos + 1), 1, true)
		: Selection.findFrom(state.doc.resolve(around.stepPos + around.step.nodeSize - 1), -1, true);
	if (!edgeOfStep) return false;
	const inEdgeBlock = selection.$head.sameParent(edgeOfStep.$head);
	if (!inEdgeBlock || !view.endOfTextblock(direction)) return false;
	const boundaryPos = backward ? around.scenarioPos : around.scenarioPos + around.scenario.nodeSize;
	const boundary = state.doc.resolve(boundaryPos);
	const parent = boundary.parent;
	const outside = Selection.findFrom(boundary, backward ? -1 : 1, true);
	const staysInParent =
		outside &&
		(boundary.depth === 0 || (outside.$head.pos >= boundary.start() && outside.$head.pos <= boundary.end()));

	if (staysInParent) {
		view.dispatch(state.tr.setSelection(outside).scrollIntoView());
		return true;
	}

	const paragraphType = state.schema.nodes.paragraph;
	if (
		(!backward || parent.type.spec.isolating) &&
		paragraphType &&
		parent.canReplaceWith(boundary.index(), boundary.index(), paragraphType)
	) {
		const tr = state.tr.insert(boundaryPos, paragraphType.create());
		tr.setSelection(TextSelection.near(tr.doc.resolve(boundaryPos + 1))).scrollIntoView();
		view.dispatch(tr);
		return true;
	}

	if (outside && !parent.type.spec.isolating) view.dispatch(state.tr.setSelection(outside).scrollIntoView());
	return true;
};

/** Select all selects the visible step, not hidden steps that a delete would silently take with it. */
export const selectStep = (editor: Editor): boolean => {
	const { state } = editor;
	const around = findStepAround(state.doc, state.selection.head);
	if (!around) return false;
	const from = state.doc.resolve(around.stepPos + 1);
	const to = state.doc.resolve(around.stepPos + around.step.nodeSize - 1);
	editor.view.dispatch(state.tr.setSelection(TextSelection.between(from, to)));
	return true;
};
