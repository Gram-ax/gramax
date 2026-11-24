import DiagramType from "@core/components/Diagram/DiagramType";
import { saltFenceInfo } from "@ext/markdown/elements/diagrams/diagrams/salt/isSaltSource";
import parseDiagramInfo from "@ext/markdown/elements/diagrams/logic/parseDiagramInfo";
import type { Editor } from "@tiptap/core";
import type { Node } from "prosemirror-model";

/**
 * Salt written as PlantUML stops being a mockup once its `@startsalt` is gone: the selected block becomes what its
 * language makes it -- a PlantUML diagram for `plant-uml`, a code block for `plantuml`, with its info string and
 * comment.
 */
const leaveSalt = (editor: Editor, node: Node, content: string) => {
	const info = saltFenceInfo(node.attrs);
	if (parseDiagramInfo(info).name === "plant-uml") {
		editor.commands.updateAttributes("diagrams", {
			content,
			diagramName: DiagramType["plant-uml"],
			language: null,
		});
		return;
	}
	editor
		.chain()
		.command(({ tr, state }) => {
			const text = content ? state.schema.text(content) : null;
			const codeBlock = state.schema.nodes.code_block.create(
				{ language: info, comment: node.attrs.comment },
				text,
			);
			tr.replaceSelectionWith(codeBlock);
			return true;
		})
		.run();
};

export default leaveSalt;
