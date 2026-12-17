import { DIAGRAM_TAGS } from "@core/components/Diagram/DiagramType";
import { MARKDOC_INLINE_NODE_TYPES } from "@ext/markdown/elements/md/model/markdocNodes";

export const COMMENT_INLINE_NODE_TYPES = ["icon", "inlineImage", ...MARKDOC_INLINE_NODE_TYPES];
export const COMMENT_BLOCK_NODE_TYPES = [
	"image",
	"code_block",
	"note",
	"diagrams",
	"drawio",
	"video",
	"openapi",
	"fragment",
	"html",
	"view",
	...DIAGRAM_TAGS,
];

export const COMMENT_NODE_TYPES = [...COMMENT_BLOCK_NODE_TYPES, ...COMMENT_INLINE_NODE_TYPES];

/** Token names as the tokenizer emits them: a code block arrives as a `fence`. */
export const COMMENT_TOKEN_TYPES = [...COMMENT_NODE_TYPES, "fence"];
