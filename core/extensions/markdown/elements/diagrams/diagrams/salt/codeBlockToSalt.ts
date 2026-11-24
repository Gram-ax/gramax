import DiagramType from "@core/components/Diagram/DiagramType";
import type { Editor } from "@tiptap/core";
import type { Node } from "prosemirror-model";

/** Salt in the language list of a code block. It has no highlighting of its own: picking it makes a mockup. */
export const SALT_BLOCK_LABEL = "Salt";

/**
 * A code block in Salt is a UI mockup in markdown (```` ```salt ````), so picking Salt for one turns it into the
 * mockup at once instead of leaving a code block that only becomes one after the article is reopened.
 */
const codeBlockToSalt = (editor: Editor, pos: number, codeBlock: Node) => {
	const mockup = editor.schema.nodes.diagrams.create({
		diagramName: DiagramType.salt,
		content: codeBlock.textContent,
		comment: codeBlock.attrs.comment,
	});
	editor
		.chain()
		.command(({ tr }) => {
			tr.replaceWith(pos, pos + codeBlock.nodeSize, mockup);
			return true;
		})
		.run();
};

export default codeBlockToSalt;
