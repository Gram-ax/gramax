import type { Node } from "prosemirror-model";
import type { EditorState } from "prosemirror-state";
import markdocNodeLeafText from "../elements/md/logic/markdocNodeLeafText";

const leafTextFuncs: ((n: Node) => string)[] = [markdocNodeLeafText];

const getSelectedText = (state: EditorState) => {
	const res =
		state.doc.textBetween(state.selection.$from.pos, state.selection.$to.pos, null, (n) => {
			for (const leafTextFunc of leafTextFuncs) {
				const res = leafTextFunc(n);
				if (res) return res;
			}
			return "";
		}) ??
		state.doc.cut(state.selection.from, state.selection.to)?.text ??
		"";
	return res;
};

export default getSelectedText;
