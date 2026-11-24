import type { Node } from "@tiptap/pm/model";
import type { Editor } from "@tiptap/react";

export interface QuestionInputEditorProps {
	node: Node;
	editor: Editor;
	getPos: () => number;
}
