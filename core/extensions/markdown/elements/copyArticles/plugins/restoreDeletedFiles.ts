import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import {
	FILE_MARK,
	fileAttrOf,
	fileOf,
	filesOf,
	restoreAfterDeletions,
} from "@ext/markdown/elements/onDocChange/resourceDeletions";
import type { Mark } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { AddMarkStep, AddNodeMarkStep, AttrStep, ReplaceAroundStep, ReplaceStep } from "@tiptap/pm/transform";

const filesReturned = (tr: Transaction): Set<string> => {
	const files = new Set<string>();
	const addMark = (mark: Mark) => {
		if (mark.type.name === FILE_MARK) files.add(mark.attrs.resourcePath);
	};

	tr.steps.forEach((step, index) => {
		// Undo of a mark removal -- the attachment's own delete button -- brings the mark back alone.
		if (step instanceof AddMarkStep || step instanceof AddNodeMarkStep) addMark(step.mark);
		if (step instanceof ReplaceStep || step instanceof ReplaceAroundStep)
			step.slice.content.descendants((node) => {
				for (const file of filesOf(node)) files.add(file);
			});
		if (step instanceof AttrStep) {
			const node = (tr.docs[index + 1] ?? tr.doc).nodeAt(step.pos);
			const file = node && fileAttrOf(node) === step.attr ? fileOf(node) : null;
			if (file) files.add(file);
		}
	});
	return files;
};

/**
 * Undo and redo bring deleted pictures, diagrams and attached files back from the trash, at their own paths:
 * no new file takes a name the trash keeps, so the path alone finds the file -- whatever node objects history holds.
 */
export const restoreDeletedFiles = (transactions: readonly Transaction[], resourceService: ResourceServiceType) => {
	for (const tr of transactions) {
		if (!tr.docChanged || !tr.getMeta("history$")) continue;
		for (const file of filesReturned(tr)) void restoreAfterDeletions(() => resourceService.restoreResource(file));
	}
};
