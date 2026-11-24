import { Extension } from "@tiptap/core";
import type { Node } from "prosemirror-model";
import { Plugin, type Transaction } from "prosemirror-state";
import { AttrStep, ReplaceAroundStep, ReplaceStep } from "prosemirror-transform";
import { fileAttrOf, fileOf, usesFile } from "./resourceDeletions";

const nodesWithReplacedFile = (transaction: Transaction): Node[] => {
	const replaced: Node[] = [];
	transaction.steps.forEach((step, index) => {
		if (!(step instanceof AttrStep)) return;
		const before = transaction.docs[index].nodeAt(step.pos);
		if (!before || fileAttrOf(before) !== step.attr) return;
		const file = fileOf(before);
		if (file && step.value !== file && !usesFile(transaction.doc, file)) replaced.push(before);
	});
	return replaced;
};

const OnDeleteNode = Extension.create({
	name: "onDeleteNode",

	addProseMirrorPlugins() {
		return [
			new Plugin({
				appendTransaction: (transactions, oldState) => {
					transactions.forEach((transaction) => {
						const isIgnored = transaction.getMeta("ignoreDeleteNode");
						if (transaction.docChanged && !isIgnored && this.options.onDeleteNodes) {
							const replaced = nodesWithReplacedFile(transaction);
							if (replaced.length) this.options.onDeleteNodes(replaced);
						}
						if (transaction.doc.content.size !== oldState.doc.content.size && transaction.docChanged) {
							const isDrop = transaction.getMeta("uiEvent") === "drop";
							if (isDrop || isIgnored) return;

							transaction.steps.forEach((step, index) => {
								const prevDoc = transaction.docs[index];
								const postDoc = transaction.docs[index + 1] ?? transaction.doc;

								if (step instanceof ReplaceStep || step instanceof ReplaceAroundStep) {
									const { from, to } = step;
									let gapTo: number, gapFrom: number;

									if (step instanceof ReplaceAroundStep) {
										gapTo = step.gapTo;
										gapFrom = step.gapFrom;
									} else {
										gapTo = step.to;
										gapFrom = step.from;
									}

									const sliceSizeChange = step.slice.size - (to - from);

									if (sliceSizeChange !== 0) {
										const removedNodes = [];
										const addedNodes = [];

										if (prevDoc?.content) {
											const docSize = prevDoc.content.size;
											const oldFrom = Math.max(Math.min(from, docSize), 0);
											const oldTo = Math.max(Math.min(to, docSize), 0);

											prevDoc.content.nodesBetween(oldFrom, oldTo, (node) => {
												removedNodes.push(node);
											});
										}

										if (postDoc?.content) {
											const docSize = postDoc.content.size;
											const newFrom = Math.max(Math.min(gapFrom ?? from, docSize), 0);
											const maxGapTo = Math.max(newFrom + step.slice.size, gapTo);
											const newTo = Math.max(Math.min(maxGapTo, docSize), 0);

											postDoc.content.nodesBetween(newFrom, newTo, (node) => {
												addedNodes.push(node);
											});
										}

										if (removedNodes.length && this.options.onDeleteNodes) {
											const nodeNeedRemove = removedNodes.filter((node) => {
												const file = fileOf(node);
												const hasSameAttrs = addedNodes.some(
													(addedNode) => fileOf(addedNode) === file,
												);
												const stillShown = !!file && usesFile(transaction.doc, file);
												return !addedNodes.includes(node) && !hasSameAttrs && !stillShown;
											});
											this.options.onDeleteNodes(nodeNeedRemove);
										}
									}
								}
							});
						}
					});

					return null;
				},
			}),
		];
	},
});

export default OnDeleteNode;
