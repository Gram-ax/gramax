import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import {
	COMMENT_BLOCK_NODE_TYPES,
	COMMENT_INLINE_NODE_TYPES,
	COMMENT_NODE_TYPES,
} from "@ext/markdown/elements/comment/edit/model/consts";

/**
 * `COMMENT_NODE_TYPES` is a list of names, and everything that decides where a comment may go reads
 * it: `commentSchemaModifier` hands out the attribute, `BlockMark` refuses a node that is not on the
 * list, `tokensModifier` reads it back from markdown. Rename a node in the real schema and every
 * one of those keeps working on a name nothing answers to any more — silently, because a comment
 * that lands nowhere throws nothing. This test is the only place the list meets the schema.
 */
describe("every node that may carry a comment exists and can hold one", () => {
	const schema = getSchema();

	COMMENT_NODE_TYPES.forEach((name) => {
		test(`${name} is a node of the real schema`, () => {
			expect(Object.keys(schema.nodes)).toContain(name);
		});

		test(`${name} was given the comment attribute`, () => {
			expect(schema.nodes[name].spec.attrs?.comment).toBeDefined();
		});
	});

	/**
	 * `BlockMark` no longer keeps a list of blocks that take the comment on the node: it asks whether
	 * the block is a text block that refuses the comment mark. The code block is the one that answers
	 * yes, and the answer has to come from the real schema — give it `marks: "comment"` and the
	 * comment would go onto the text inside a fence, which markdown cannot carry back.
	 */
	test("the code block takes no marks, so its comment can only sit on the node", () => {
		expect(schema.nodes.code_block.isTextblock).toBe(true);
		expect(schema.nodes.code_block.allowsMarkType(schema.marks.comment)).toBe(false);
	});

	test("the two halves of the list do not overlap", () => {
		const overlap = COMMENT_BLOCK_NODE_TYPES.filter((name) => COMMENT_INLINE_NODE_TYPES.includes(name));

		expect(overlap).toEqual([]);
	});
});
