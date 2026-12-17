import liftBlocksOutOfLines, { liftOut } from "@ext/markdown/core/edit/logic/Prosemirror/liftBlocksOutOfLines";

const text = (content: string) => ({ type: "text", content });
const line = (...children: object[]) => [
	{ type: "paragraph_open", tag: "p" },
	{ type: "inline", children },
	{ type: "paragraph_close", tag: "p" },
];
const types = (tokens: { type: string; children?: { content?: string }[] }[]) =>
	tokens.map((token) =>
		token.type === "inline" ? `inline(${token.children.map((child) => child.content ?? "").join("")})` : token.type,
	);

describe("liftBlocksOutOfLines", () => {
	test("splits a line around a block written inside it", () => {
		const tokens = line(text("Before "), liftOut({ type: "include" }), text(" after"));

		expect(types(liftBlocksOutOfLines(tokens))).toEqual([
			"paragraph_open",
			"inline(Before)",
			"paragraph_close",
			"include",
			"paragraph_open",
			"inline(after)",
			"paragraph_close",
		]);
	});

	test("leaves a list item its leading paragraph when the block opens the item", () => {
		const tokens = [{ type: "list_item_open" }, ...line(liftOut({ type: "include" })), { type: "list_item_close" }];

		expect(types(liftBlocksOutOfLines(tokens))).toEqual([
			"list_item_open",
			"paragraph_open",
			"inline()",
			"paragraph_close",
			"include",
			"list_item_close",
		]);
	});

	test("gives a list item a leading paragraph when a block stands alone in it", () => {
		const tokens = [{ type: "list_item_open" }, { type: "include" }, { type: "list_item_close" }];

		expect(types(liftBlocksOutOfLines(tokens))).toEqual([
			"list_item_open",
			"paragraph_open",
			"inline()",
			"paragraph_close",
			"include",
			"list_item_close",
		]);
	});

	test("does not touch a line without blocks", () => {
		const tokens = line(text("Plain"));

		expect(liftBlocksOutOfLines(tokens)).toEqual(tokens);
	});
});
