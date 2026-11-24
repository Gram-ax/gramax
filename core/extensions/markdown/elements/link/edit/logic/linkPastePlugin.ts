import isVideoSupported from "@ext/markdown/elements/video/logic/isVideoSupported";
import { TextSelection } from "@tiptap/pm/state";
import { Plugin } from "prosemirror-state";

function isValidURL(url) {
	const urlPattern = /^(https?:\/\/[^\s]+)$/;
	return urlPattern.test(url);
}

function wrapSelectionWithLink(view, url) {
	const { state, dispatch } = view;
	const { from, to, empty } = state.selection;
	if (empty || to - from < 2) return false;

	let tr = state.tr.addMark(from, to, state.schema.marks.link.create({ href: url }));
	tr = tr.setSelection(TextSelection.near(tr.doc.resolve(to)));

	dispatch(tr);
	return true;
}

const addVideo = (editor, url) => {
	return editor.commands.insertContentAt(editor.state.selection.from, {
		type: "video",
		attrs: { path: url },
	});
};

export function linkPastePlugin(editor) {
	return new Plugin({
		props: {
			handlePaste(view, event) {
				const clipboardData = event.clipboardData;
				if (!clipboardData) return false;

				const pastedText = clipboardData.getData("text").trim();
				if (!isValidURL(pastedText)) return false;

				if (wrapSelectionWithLink(view, pastedText)) return true;
				const canInsertVideo = Boolean(view.state.schema.nodes.video);
				if (canInsertVideo && view.state.selection.empty && isVideoSupported(pastedText)) {
					return addVideo(editor, pastedText);
				}

				return false;
			},
		},
	});
}
