import { COMMENT_INLINE_NODE_TYPES } from "@ext/markdown/elements/comment/edit/model/consts";
import type { JSONContent } from "@tiptap/core";

/**
 * Puts the comment back on an icon or an inline image as a mark before the document is written: the
 * serializer closes the wrapper where the mark run ends, and a comment kept in the node's attributes split one comment into three wrappers.
 */
const inlineCommentFormatterTransformer = (node: JSONContent): JSONContent => {
	const id = node?.attrs?.comment?.id;
	if (!id || !COMMENT_INLINE_NODE_TYPES.includes(node.type)) return node;

	return {
		...node,
		attrs: { ...node.attrs, comment: { id: null } },
		marks: [...(node.marks ?? []), { type: "comment", attrs: { id } }],
	};
};

export default inlineCommentFormatterTransformer;
