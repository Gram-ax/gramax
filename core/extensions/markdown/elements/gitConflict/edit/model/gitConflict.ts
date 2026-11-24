import GitConflictComponent from "@ext/markdown/elements/gitConflict/edit/components/GitConflictComponent";
import {
	gitConflictSchema,
	gitConflictSideSchema,
} from "@ext/markdown/elements/gitConflict/edit/model/gitConflictSchema";
import getExtensionOptions from "@ext/markdown/logic/getExtensionOptions";
import { mergeAttributes, Node } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, type Transaction } from "@tiptap/pm/state";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { Mapping } from "prosemirror-transform";

const conflicts = (doc: ProseMirrorNode) => {
	const result: { node: ProseMirrorNode; pos: number }[] = [];
	doc.descendants((node, pos) => {
		if (node.type.name === "gitConflict") {
			result.push({ node, pos });
			return false;
		}
		return true;
	});
	return result;
};

const sideOf = (node: ProseMirrorNode, kind: "mine" | "incoming") => {
	let found: ProseMirrorNode | null = null;
	node.forEach((side) => {
		if (side.attrs.kind === kind) found = side;
	});
	return found as ProseMirrorNode | null;
};

const sidesAgree = (node: ProseMirrorNode) => {
	const mine = sideOf(node, "mine");
	const incoming = sideOf(node, "incoming");
	return !!mine && !!incoming && mine.content.eq(incoming.content);
};

const mineChanged = (before: ProseMirrorNode, after: ProseMirrorNode) => {
	const [was, is] = [sideOf(before, "mine"), sideOf(after, "mine")];
	return !!was && !!is && !was.content.eq(is.content);
};

/** A change the reader made: other plugins' appended fixes and changes kept out of history are not. */
const isReaderEdit = (transaction: Transaction) =>
	transaction.docChanged &&
	!transaction.getMeta("appendedTransaction") &&
	transaction.getMeta("addToHistory") !== false;

// An open conflict shows the reader's side, so typing into it is the reader writing their own answer.
const editedResolution = (before: ProseMirrorNode, node: ProseMirrorNode, byReader: boolean) => {
	if (!byReader || !mineChanged(before, node)) return null;
	return sidesAgree(node) ? "incoming" : "mine";
};

export const GitConflict = Node.create({
	...getExtensionOptions({ schema: gitConflictSchema, name: "gitConflict" }),

	parseHTML() {
		return [{ tag: "git-conflict" }];
	},

	renderHTML({ HTMLAttributes }) {
		return ["git-conflict", mergeAttributes(HTMLAttributes), 0];
	},

	addNodeView() {
		return ReactNodeViewRenderer(GitConflictComponent);
	},

	addProseMirrorPlugins() {
		return [
			new Plugin({
				appendTransaction: (transactions, oldState, newState) => {
					if (!transactions.some((transaction) => transaction.docChanged)) return null;
					const byReader = transactions.some(isReaderEdit);
					const previous = conflicts(oldState.doc);
					const mapping = new Mapping();
					transactions.forEach((transaction) => mapping.appendMapping(transaction.mapping));
					const tr = newState.tr;
					let changed = false;

					previous.forEach(({ node: before, pos }) => {
						const mappedPos = mapping.map(pos, 1);
						const node = newState.doc.nodeAt(mappedPos);
						if (node?.type.name !== "gitConflict" || before.content.eq(node.content)) return;

						const resolution = node.attrs.resolution ?? editedResolution(before, node, byReader);
						if (node.attrs.raw || resolution !== node.attrs.resolution) {
							tr.setNodeMarkup(mappedPos, undefined, { ...node.attrs, raw: "", resolution });
							changed = true;
						}

						// And the snapshot of each side that changed. The formatter writes a side's `raw` back
						// verbatim when it has one, so a side still holding the bytes it was parsed from would
						// put them back over whatever was typed into it.
						node.forEach((side, sideOffset, index) => {
							const sideBefore = index < before.childCount ? before.child(index) : null;
							if (!side.attrs.raw || !sideBefore || sideBefore.content.eq(side.content)) return;
							tr.setNodeMarkup(mappedPos + 1 + sideOffset, undefined, { ...side.attrs, raw: "" });
							changed = true;
						});
					});

					return changed ? tr : null;
				},
			}),
		];
	},
});

const sideKinds = {
	gitConflictBaseSide: "base",
	gitConflictIncomingSide: "incoming",
	gitConflictMineSide: "mine",
} as const;

const createGitConflictSide = (name: keyof typeof sideKinds) =>
	Node.create({
		...getExtensionOptions({ schema: gitConflictSideSchema(sideKinds[name]), name }),

		parseHTML() {
			return [{ tag: `git-conflict-side[data-git-conflict-side="${sideKinds[name]}"]` }];
		},

		renderHTML({ HTMLAttributes }) {
			return [
				"git-conflict-side",
				mergeAttributes(HTMLAttributes, { "data-git-conflict-side": HTMLAttributes.kind }),
				0,
			];
		},

		addNodeView() {
			if (name !== "gitConflictBaseSide") return null;
			return () => ({ dom: document.createElement("git-conflict-side"), ignoreMutation: () => true });
		},
	});

export const GitConflictMineSide = createGitConflictSide("gitConflictMineSide");
export const GitConflictBaseSide = createGitConflictSide("gitConflictBaseSide");
export const GitConflictIncomingSide = createGitConflictSide("gitConflictIncomingSide");
