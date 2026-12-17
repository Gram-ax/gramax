import { editName as BLOCK_FIELD_NAME } from "@ext/markdown/elements/blockContentField/consts";
import { editName as BLOCK_PROPERTY } from "@ext/markdown/elements/blockProperty/consts";
import type { Node } from "@tiptap/pm/model";
import {
	AddMarkStep,
	AddNodeMarkStep,
	AttrStep,
	RemoveMarkStep,
	RemoveNodeMarkStep,
	ReplaceAroundStep,
	ReplaceStep,
	type Step,
} from "@tiptap/pm/transform";
import type { Selection, Transaction } from "prosemirror-state";

const isEditableBlockNode = (node: Node): boolean =>
	node.type.name === BLOCK_FIELD_NAME || node.type.name === BLOCK_PROPERTY;

const stepsContentHasBlockField = (transaction: Transaction): boolean => {
	return transaction.steps.some((step) => {
		if (!(step instanceof ReplaceStep) && !(step instanceof ReplaceAroundStep)) return false;

		let found = false;
		step.slice.content.descendants((node) => {
			if (isEditableBlockNode(node)) {
				found = true;
				return false;
			}
		});
		return found;
	});
};

const isRangeInTitle = (doc: Node, from: number, to: number): boolean => {
	const titleNode = doc.firstChild;
	if (!titleNode) return false;
	return from >= 0 && to <= titleNode.nodeSize - 1;
};

const isSelectionInTitle = (doc: Node, selection: Selection): boolean => {
	const titleNode = doc.firstChild;
	if (!titleNode) return false;
	return selection.from >= 0 && selection.to <= titleNode.nodeSize - 1;
};

const isRangeInEditableBlock = (doc: Node, from: number, to: number): boolean => {
	if (from < 0 || to > doc.content.size || from > to) return false;

	const resolvedFrom = doc.resolve(from);
	for (let depth = resolvedFrom.depth; depth > 0; depth--) {
		const node = resolvedFrom.node(depth);
		if (isEditableBlockNode(node)) {
			return from >= resolvedFrom.start(depth) && to <= resolvedFrom.end(depth);
		}
	}

	return false;
};

const getStepRange = (step: Step): { from: number; to: number } | null => {
	if (
		step instanceof ReplaceStep ||
		step instanceof ReplaceAroundStep ||
		step instanceof AddMarkStep ||
		step instanceof RemoveMarkStep
	) {
		return { from: step.from, to: step.to };
	}

	if (step instanceof AttrStep || step instanceof AddNodeMarkStep || step instanceof RemoveNodeMarkStep) {
		return { from: step.pos, to: step.pos };
	}

	return null;
};

const areAllStepsInEditableArea = (transaction: Transaction): boolean => {
	for (let i = 0; i < transaction.steps.length; i++) {
		const step = transaction.steps[i];
		const docBefore = transaction.docs[i];
		if (!docBefore) return false;

		const range = getStepRange(step);
		if (!range) return false;

		if (isRangeInEditableBlock(docBefore, range.from, range.to)) continue;

		if (
			isRangeInTitle(docBefore, range.from, range.to) &&
			isSelectionInTitle(transaction.doc, transaction.selection)
		) {
			continue;
		}

		return false;
	}

	return true;
};

const selectionRule = (transaction: Transaction): boolean => {
	if (!transaction.docChanged) return true;
	if (stepsContentHasBlockField(transaction)) return false;

	return areAllStepsInEditableArea(transaction);
};

export default selectionRule;
