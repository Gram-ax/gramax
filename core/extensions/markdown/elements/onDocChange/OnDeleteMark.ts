import { Extension } from "@tiptap/core";
import type { Mark } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "prosemirror-state";
import { usesFile } from "./resourceDeletions";

const OnDeleteMark = Extension.create({
	name: "OnDeleteMark",

	addProseMirrorPlugins() {
		return [
			new Plugin({
				key: new PluginKey("OnDeleteMark"),
				appendTransaction: (transactions, oldState, newState) => {
					const isIgnored = transactions.some((tr) => tr.getMeta("ignoreDeleteMark"));
					if (isIgnored) return null;

					if (transactions.some((tr) => tr.docChanged)) {
						let oldMarks = [],
							newMarks = [];

						oldState.doc.descendants((node) => {
							if (node.isText) oldMarks = oldMarks.concat(node.marks);
						});

						newState.doc.descendants((node) => {
							if (node.isText) newMarks = newMarks.concat(node.marks);
						});

						const removeMarks: Mark[] = [];
						for (const oldMark of oldMarks) {
							const found = newMarks.find((newMark) => newMark.eq(oldMark));
							if (found) continue;
							// Only an attachment that really left: walking the document for every link would slow typing.
							if (oldMark.type.name === "file" && usesFile(newState.doc, oldMark.attrs.resourcePath))
								continue;
							removeMarks.push(oldMark);
						}
						if (this.options.onDeleteMarks) this.options.onDeleteMarks(removeMarks);
					}
					return null;
				},
			}),
		];
	},
});

export default OnDeleteMark;
