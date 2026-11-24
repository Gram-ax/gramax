import getExtensions from "@ext/markdown/core/edit/logic/getExtensions";
import Comment from "@ext/markdown/elements/comment/edit/model/comment";
import { JoinLists } from "@ext/markdown/elements/joinLists/joinLists";
import CustomBulletList from "@ext/markdown/elements/list/edit/models/bulletList/model/customBulletList";
import CustomListItem from "@ext/markdown/elements/list/edit/models/listItem/model/listItem";
import CustomOrderList from "@ext/markdown/elements/list/edit/models/orderList/model/customOrderList";
import getMoveNode from "@ext/markdown/elements/moveNode/edit/logic/moveFunctions";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import { Editor, type Extensions, type JSONContent, Node as TiptapNode } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { UndoRedo } from "@tiptap/extensions";
import { undoDepth } from "@tiptap/pm/history";
import type { Node } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";

const paragraph = (text = ""): JSONContent => ({
	type: "paragraph",
	content: text ? [{ type: "text", text }] : undefined,
});
const item = (text: string): JSONContent => ({ type: "listItem", content: [paragraph(text)] });
const ordered = (start: number, ...items: string[]): JSONContent => ({
	type: "orderedList",
	attrs: { start },
	content: items.map(item),
});
const bullet = (...content: JSONContent[]): JSONContent => ({
	type: "bulletList",
	content: [{ type: "listItem", content }],
});
const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });

/** Список 1–2, абзац, список 3–4, абзац, список 5 — каждый случай начинает с нее заново. */
const fixture = () => doc(ordered(1, "a", "b"), paragraph("x"), ordered(3, "c", "d"), paragraph("y"), ordered(5, "e"));

let editor: Editor;
let updates = 0;
const listExtensions = () => [
	Document,
	Paragraph,
	Text,
	CustomListItem,
	CustomOrderList,
	CustomBulletList,
	JoinLists,
	UndoRedo,
];
const open = (content: JSONContent, extensions: Extensions = listExtensions()) => {
	updates = 0;
	editor = new Editor({
		element: document.createElement("div"),
		content,
		extensions,
		onUpdate: () => updates++,
	});
};

const json = (): JSONContent => editor.getJSON();
const topLists = () => {
	const lists: { node: Node; pos: number }[] = [];
	editor.state.doc.forEach((node, offset) => {
		if (node.type.name === "orderedList") lists.push({ node, pos: offset });
	});
	return lists;
};
const starts = () => topLists().map(({ node }) => node.attrs.start);
const counts = () => topLists().map(({ node }) => node.childCount);
const newItem = () => editor.schema.nodeFromJSON(item("new"));
const itemRange = (list: { node: Node; pos: number }, index: number) => {
	let from = list.pos + 1;
	for (let i = 0; i < index; i++) from += list.node.child(i).nodeSize;
	return { from, to: from + list.node.child(index).nodeSize };
};
const appendItem = (listIndex: number) => {
	const list = topLists()[listIndex];
	editor.view.dispatch(editor.state.tr.insert(list.pos + list.node.nodeSize - 1, newItem()));
};
const deleteItem = (listIndex: number, itemIndex: number) => {
	const { from, to } = itemRange(topLists()[listIndex], itemIndex);
	editor.view.dispatch(editor.state.tr.delete(from, to));
};
const deleteLists = (...indexes: number[]) => {
	const tr = editor.state.tr;
	for (const index of [...indexes].sort((a, b) => b - a)) {
		const list = topLists()[index];
		tr.delete(list.pos, list.pos + list.node.nodeSize);
	}
	editor.view.dispatch(tr);
};
/** Курсор в конец первого абзаца пункта. */
const cursorIntoItem = (listIndex: number, itemIndex: number) => {
	editor.commands.setTextSelection(itemRange(topLists()[listIndex], itemIndex).to - 2);
};
/** Правило ввода живет в handleTextInput; insertContent его не зовет. Пробел набирается как в редакторе. */
const typeSpaceAtCursor = () => {
	const pos = editor.state.selection.from;
	const insertSpace = () => editor.state.tr.insertText(" ", pos, pos);
	return Boolean(
		editor.view.someProp("handleTextInput", (handler) => handler(editor.view, pos, pos, " ", insertSpace)),
	);
};

/** Курсор сразу за текстом — чтобы не считать позиции вложенных пунктов руками; текст должен быть один. */
const cursorAfterText = (text: string) => {
	const positions: number[] = [];
	editor.state.doc.descendants((node, at) => {
		if (node.isText && node.text === text) positions.push(at + node.nodeSize);
	});
	if (positions.length !== 1) throw new Error(`text "${text}" occurs ${positions.length} times, expected once`);
	editor.commands.setTextSelection(positions[0]);
};
const nestedLists = (itemIndex = 0) =>
	(json().content[0].content[itemIndex].content as JSONContent[]).filter((node) => node.type === "orderedList");

describe("Ordered list continuation follows the previous list", () => {
	test("an item appended to the first list shifts the chain", () => {
		open(fixture());
		appendItem(0);
		expect(starts()).toEqual([1, 4, 6]);
	});

	test("an item deleted from the second list shifts only what follows", () => {
		open(fixture());
		deleteItem(1, 1);
		expect(starts()).toEqual([1, 3, 4]);
		expect(counts()).toEqual([2, 1, 1]);
	});

	test.each([
		["from 1", fixture(), [1, 3]],
		[
			"from 7",
			doc(ordered(7, "a", "b"), paragraph("x"), ordered(9, "c", "d"), paragraph("y"), ordered(11, "e")),
			[7, 9],
		],
		[
			"from 0",
			doc(ordered(0, "a", "b"), paragraph("x"), ordered(2, "c", "d"), paragraph("y"), ordered(4, "e")),
			[0, 2],
		],
	])("a deleted first list hands its number to the chain (%s)", (_, content, expected) => {
		open(content);
		deleteLists(0);
		expect(starts()).toEqual(expected);
	});

	test("two lists deleted in one transaction hand the number through both", () => {
		open(fixture());
		deleteLists(0, 1);
		expect(starts()).toEqual([1]);
	});

	test("a list that keeps only its middle item is still the same list", () => {
		open(doc(ordered(1, "a", "b", "c"), paragraph("x"), ordered(4, "d")));
		const list = topLists()[0];
		const last = itemRange(list, 2);
		const first = itemRange(list, 0);
		editor.view.dispatch(editor.state.tr.delete(last.from, last.to).delete(first.from, first.to));
		expect(starts()).toEqual([1, 2]);
	});

	test("undo takes the shift back with the edit in one step, redo brings both back", () => {
		open(fixture());
		appendItem(0);
		const depth = undoDepth(editor.state);
		editor.commands.undo();
		expect(starts()).toEqual([1, 3, 5]);
		expect(undoDepth(editor.state)).toBe(depth - 1);
		editor.commands.redo();
		expect(starts()).toEqual([1, 4, 6]);
	});

	test("a list renumbered by the same edit gives its chain the new number", () => {
		open(fixture());
		const list = topLists()[0];
		editor.view.dispatch(
			editor.state.tr
				.insert(list.pos + list.node.nodeSize - 1, newItem())
				.setNodeMarkup(list.pos, undefined, { ...list.node.attrs, start: 7 }),
		);
		expect(starts()).toEqual([7, 10, 12]);
	});

	test("a renumbered list in the middle of the chain is not shifted itself", () => {
		open(fixture());
		const list = topLists()[1];
		editor.view.dispatch(
			editor.state.tr
				.insert(list.pos + list.node.nodeSize - 1, newItem())
				.setNodeMarkup(list.pos, undefined, { ...list.node.attrs, start: 7 }),
		);
		expect(starts()).toEqual([1, 7, 10]);
	});
});

describe("Ordered list continuation leaves unrelated lists alone", () => {
	test("a list with a gap in numbering is not a continuation", () => {
		open(doc(ordered(1, "a", "b", "c", "d"), paragraph("x"), ordered(7, "e")));
		appendItem(0);
		expect(starts()).toEqual([1, 7]);
	});

	test("a list inside a bullet item does not continue the list outside", () => {
		open(doc(ordered(1, "a", "b"), bullet(paragraph("x"), ordered(3, "c", "d"))));
		appendItem(0);
		const nested = json().content[1].content[0].content[1];
		expect(nested).toMatchObject({ type: "orderedList", attrs: { start: 3 } });
	});

	test("a bullet list between two numbered lists does not break the chain", () => {
		open(doc(ordered(1, "a", "b"), bullet(paragraph("x")), ordered(3, "c", "d")));
		appendItem(0);
		expect(starts()).toEqual([1, 4]);
	});

	test("a nested chain turned into a bullet list restarts, the outer list is untouched", () => {
		open(
			doc({
				type: "orderedList",
				attrs: { start: 7 },
				content: [
					{
						type: "listItem",
						content: [paragraph("a"), ordered(1, "b", "c"), paragraph("x"), ordered(3, "d", "e")],
					},
				],
			}),
		);
		const outer = topLists()[0];
		const firstNested = outer.pos + 1 + 1 + outer.node.child(0).child(0).nodeSize;
		editor.commands.setTextSelection(firstNested + 3);
		editor.commands.toggleBulletList();
		const itemContent = json().content[0].content[0].content;
		expect(itemContent[1].type).toBe("bulletList");
		expect(itemContent[3]).toMatchObject({ type: "orderedList", attrs: { start: 1 } });
		expect(starts()).toEqual([7]);
	});

	test("lists swapped in place keep their numbers", () => {
		open(fixture());
		const [first, second] = topLists();
		editor.view.dispatch(
			editor.state.tr
				.replaceWith(second.pos, second.pos + second.node.nodeSize, first.node)
				.replaceWith(first.pos, first.pos + first.node.nodeSize, second.node),
		);
		expect(starts()).toEqual([3, 1, 5]);
	});

	test("replacing the whole document recalculates nothing", () => {
		open(fixture());
		editor.commands.setContent(doc(ordered(1, "a", "b"), paragraph("x"), ordered(7, "c")));
		expect(starts()).toEqual([1, 7]);
		expect(updates).toBe(1);
	});
});

describe("Ordered list continuation survives edits that keep the list", () => {
	test("Enter twice at the end of the list lifts the empty item out and the chain follows the shrunken list", () => {
		open(fixture());
		cursorIntoItem(0, 1);
		editor.commands.keyboardShortcut("Enter");
		expect(starts()).toEqual([1, 4, 6]);
		editor.commands.keyboardShortcut("Enter");
		expect(editor.getJSON().content[1]).toEqual(paragraph());
		expect(starts()).toEqual([1, 3, 5]);
	});

	test("the last item lifted out of the list leaves the chain on the shrunken list", () => {
		open(fixture());
		cursorIntoItem(0, 1);
		editor.commands.liftListItem("listItem");
		expect(editor.getJSON().content[1]).toEqual(paragraph("b"));
		expect(starts()).toEqual([1, 2, 4]);
	});

	test("the last item sunk into a sublist leaves the chain on the outer list", () => {
		open(doc(ordered(1, "a", "b", "c"), paragraph("x"), ordered(4, "d")));
		cursorIntoItem(0, 2);
		editor.commands.keyboardShortcut("Tab");
		expect(json().content[0].content[1].content[1]).toMatchObject({
			type: "orderedList",
			attrs: { start: 1 },
		});
		expect(starts()).toEqual([1, 3]);
	});

	test("an item lifted from a nested list into the outer one leaves the nested chain on the nested list", () => {
		open(
			doc({
				type: "orderedList",
				attrs: { start: 7 },
				content: [
					{
						type: "listItem",
						content: [paragraph("a"), ordered(1, "b", "c"), paragraph("x"), ordered(3, "d")],
					},
				],
			}),
		);
		const outer = topLists()[0];
		const nested = outer.pos + 1 + 1 + outer.node.child(0).child(0).nodeSize;
		editor.commands.setTextSelection(nested + 1 + outer.node.child(0).child(1).child(0).nodeSize + 2);
		editor.commands.liftListItem("listItem");
		const items = json().content[0].content;
		expect(items.map((item) => item.content[0].content[0].text)).toEqual(["a", "c", "x"]);
		expect(items[0].content[1]).toMatchObject({ type: "orderedList", attrs: { start: 1 } });
		expect(items[2].content[1]).toMatchObject({ type: "orderedList", attrs: { start: 2 } });
		expect(starts()).toEqual([7]);
	});

	test("swapping the two items of a two-item list keeps the chain", () => {
		open(fixture());
		cursorIntoItem(0, 1);
		getMoveNode("Mod-ArrowUp").rules[0]({ editor } as never);
		expect(topLists()[0].node.textContent).toBe("ba");
		expect(starts()).toEqual([1, 3, 5]);
	});

	test("the last item moved out of the list past a paragraph leaves the chain on the shrunken list", () => {
		open(
			doc(
				ordered(1, "a", "b"),
				paragraph("x"),
				paragraph("z"),
				ordered(3, "c", "d"),
				paragraph("y"),
				ordered(5, "e"),
			),
		);
		cursorAfterText("b");
		getMoveNode("Mod-ArrowDown").rules[0]({ editor } as never);
		expect(json().content.map((node) => node.type)).toEqual([
			"orderedList",
			"paragraph",
			"orderedList",
			"paragraph",
			"orderedList",
			"paragraph",
			"orderedList",
		]);
		expect(starts()).toEqual([1, 1, 2, 4]);
		expect(counts()).toEqual([1, 1, 2, 1]);
	});

	test("the only item of a list moved down past a paragraph keeps the caret in that item", () => {
		open(doc(bullet(paragraph("a")), paragraph("x"), paragraph("y")));
		cursorAfterText("a");
		getMoveNode("Mod-ArrowDown").rules[0]({ editor } as never);
		expect(json().content.map((node) => node.type)).toEqual(["paragraph", "bulletList", "paragraph"]);
		expect(editor.state.selection.$from.parent.textContent).toBe("a");
	});

	test("pasting a paragraph into the empty only item keeps the list", () => {
		open(doc(ordered(1, ""), paragraph("x"), ordered(2, "b")));
		cursorIntoItem(0, 0);
		editor.commands.insertContent(paragraph("pasted"));
		expect(editor.getJSON().content[0]).toMatchObject(ordered(1, "pasted"));
		expect(starts()).toEqual([1, 2]);
	});
});

describe("Ordered list continuation through merged lists", () => {
	test("deleting the paragraph between lists merges them and the chain goes on", () => {
		open(fixture());
		const [first, second] = topLists();
		editor.view.dispatch(
			editor.state.tr.delete(first.pos + first.node.nodeSize, second.pos).join(first.pos + first.node.nodeSize),
		);
		expect(starts()).toEqual([1, 5]);
		expect(counts()).toEqual([4, 1]);
	});

	test("a list typed before its neighbour and joined with it in one transaction keeps the chain", () => {
		open(
			doc(
				ordered(1, "a", "b", "c"),
				paragraph("x"),
				paragraph(),
				ordered(4, "d", "e"),
				paragraph("z"),
				ordered(6, "f", "g"),
			),
		);
		const empty = topLists()[1].pos - 2;
		const typed = editor.schema.nodeFromJSON(ordered(4, "typed"));
		editor.view.dispatch(editor.state.tr.replaceWith(empty, empty + 2, typed).join(empty + typed.nodeSize));
		expect(starts()).toEqual([1, 4, 7]);
		expect(counts()).toEqual([3, 3, 2]);
	});

	test("a list typed before its neighbour is merged by JoinLists in its own batch and keeps the chain", () => {
		open(
			doc(
				ordered(1, "a", "b", "c"),
				paragraph("x"),
				paragraph(),
				ordered(4, "d", "e"),
				paragraph("z"),
				ordered(6, "f", "g"),
			),
		);
		editor.commands.setTextSelection(topLists()[1].pos - 1);
		editor.commands.insertContent("4.");
		expect(typeSpaceAtCursor()).toBe(true);
		expect(starts()).toEqual([1, 4, 7]);
		expect(counts()).toEqual([3, 3, 2]);
	});

	test.each([
		["the list extensions", listExtensions],
		["the editor's own extensions", () => [...getExtensions(), Comment, Document]],
	])(
		"a list typed into the paragraph right under its list is merged into it and the chain follows (%s)",
		(_, extensions) => {
			open(
				doc(
					ordered(1, "a", "b"),
					paragraph(),
					paragraph("x"),
					ordered(3, "c", "d"),
					paragraph("y"),
					ordered(5, "e"),
				),
				extensions(),
			);
			const first = topLists()[0];
			editor.commands.setTextSelection(first.pos + first.node.nodeSize + 1);
			editor.commands.insertContent("1.");
			expect(typeSpaceAtCursor()).toBe(true);
			expect(starts()).toEqual([1, 4, 6]);
			expect(counts()).toEqual([3, 2, 1]);
		},
	);

	test("a list pasted right before another is merged into it and the chain follows the merged list", () => {
		open(fixture());
		editor.commands.insertContentAt(0, "<ol><li>p</li></ol>");
		expect(starts()).toEqual([1, 4, 6]);
		expect(counts()).toEqual([3, 2, 1]);
	});
});

describe("Ordered list continuation stays inside the domain", () => {
	test("a shift past the top of the domain is not applied", () => {
		open(doc(ordered(999999998, "a"), paragraph("x"), ordered(999999999, "b")));
		appendItem(0);
		expect(starts()).toEqual([999999998, 999999999]);
	});

	test("a shift up to the top of the domain is applied", () => {
		open(doc(ordered(999999997, "a"), paragraph("x"), ordered(999999998, "b")));
		appendItem(0);
		expect(starts()).toEqual([999999997, 999999999]);
	});
});

describe("Ordered list continuation keeps counting across a split", () => {
	/** Список 1–4 и продолжение 5 через абзац: пояснение вставляют в середину первого. */
	const split = () => doc(ordered(1, "a", "b", "c", "d"), paragraph("x"), ordered(5, "e"));

	test("an explanation typed into the middle of a list leaves the second part counting on", () => {
		open(doc(ordered(1, "a", "b", "c", "d")));
		cursorAfterText("b");
		editor.commands.keyboardShortcut("Enter");
		editor.commands.keyboardShortcut("Enter");
		expect(json().content[1]).toEqual(paragraph());
		expect(starts()).toEqual([1, 3]);
		expect(counts()).toEqual([2, 2]);
	});

	test("lists that continued the split list keep their numbers", () => {
		open(split());
		cursorAfterText("b");
		editor.commands.keyboardShortcut("Enter");
		expect(starts()).toEqual([1, 6]);
		editor.commands.keyboardShortcut("Enter");
		expect(starts()).toEqual([1, 3, 5]);
	});

	test("a nested list splits inside its own item and leaves the outer list alone", () => {
		open(
			doc({
				type: "orderedList",
				attrs: { start: 7 },
				content: [{ type: "listItem", content: [paragraph("a"), ordered(1, "b", "c", "d", "e")] }],
			}),
		);
		cursorAfterText("c");
		editor.commands.keyboardShortcut("Enter");
		editor.commands.keyboardShortcut("Enter");
		expect(nestedLists().map((list) => list.attrs.start)).toEqual([1, 3]);
		expect(json().content[0].attrs.start).toBe(7);
		expect(json().content[0].content).toHaveLength(1);
	});

	test("a step turned into a paragraph drops out of the count and the rest moves up by one", () => {
		open(split());
		cursorAfterText("c");
		editor.commands.toggleOrderedList();
		expect(starts()).toEqual([1, 3, 4]);
		expect(counts()).toEqual([2, 1, 1]);
	});

	test("a step turned bulleted in the same edit stands between the parts without breaking the count", () => {
		open(split());
		cursorAfterText("c");
		editor.chain().toggleOrderedList().toggleBulletList().run();
		expect(json().content[1].type).toBe("bulletList");
		expect(starts()).toEqual([1, 3, 4]);
		expect(counts()).toEqual([2, 1, 1]);
	});

	test("two explanations in one edit give three parts counting through", () => {
		open(doc(ordered(1, "a", "b", "c", "d", "e", "f"), paragraph("y"), ordered(7, "g")));
		const list = topLists()[0];
		const afterSecond = itemRange(list, 1).to;
		const afterFourth = itemRange(list, 3).to;
		const explanation = editor.schema.nodeFromJSON(paragraph("x"));
		editor.view.dispatch(
			editor.state.tr
				.replaceWith(afterFourth, afterFourth, explanation)
				.replaceWith(afterSecond, afterSecond, explanation),
		);
		expect(starts()).toEqual([1, 3, 5, 7]);
	});

	test("undo takes the split and its numbers back in one step", () => {
		open(split());
		cursorAfterText("b");
		editor.commands.keyboardShortcut("Enter");
		editor.commands.keyboardShortcut("Enter");
		expect(starts()).toEqual([1, 3, 5]);
		expect(counts()).toEqual([2, 2, 1]);
		const depth = undoDepth(editor.state);
		editor.commands.undo();
		expect(starts()).toEqual([1, 5]);
		expect(counts()).toEqual([4, 1]);
		expect(undoDepth(editor.state)).toBe(depth - 1);
	});
});

describe("Ordered list continuation joins only real parts of a split", () => {
	test("the bullet list button converts the whole list, and what followed it starts from 1", () => {
		open(doc(ordered(1, "a", "b", "c", "d"), paragraph("x"), ordered(5, "e")));
		cursorAfterText("c");
		editor.commands.toggleBulletList();
		expect(json().content[0].type).toBe("bulletList");
		expect(starts()).toEqual([1]);
	});

	test("the numbered list button on a nested step lifts it out, and the nested part below starts over", () => {
		open(
			doc({
				type: "orderedList",
				attrs: { start: 7 },
				content: [{ type: "listItem", content: [paragraph("a"), ordered(1, "b", "c", "d")] }],
			}),
		);
		cursorAfterText("c");
		editor.commands.toggleOrderedList();
		expect(json().content[0].attrs.start).toBe(7);
		expect(json().content[0].content).toHaveLength(2);
		expect(nestedLists(0).map((list) => list.attrs.start)).toEqual([1]);
		expect(nestedLists(1).map((list) => list.attrs.start)).toEqual([1]);
	});

	test("a list typed after an explanation is a new list, and the list above does not move it", () => {
		open(doc(ordered(1, "a", "b"), paragraph("x"), paragraph()));
		editor.commands.setTextSelection(editor.state.doc.content.size - 1);
		editor.commands.insertContent("1.");
		expect(typeSpaceAtCursor()).toBe(true);
		expect(starts()).toEqual([1, 1]);
		appendItem(0);
		expect(starts()).toEqual([1, 1]);
	});
});

/** An image node without a NodeView: moving needs only atomicity and node selection. */
const ImageStub = TiptapNode.create({
	name: "image",
	group: "block listItemContent",
	atom: true,
	selectable: true,
	draggable: true,
	parseHTML: () => [{ tag: "img" }],
	renderHTML: () => ["img"],
});
const image: JSONContent = { type: "image" };
const items = (...content: JSONContent[][]): JSONContent => ({
	type: "bulletList",
	content: content.map((itemContent) => ({ type: "listItem", content: itemContent })),
});
/** Structure without attributes: listItem JSON carries service checked/isTaskItem. */
const shape = () => editor.state.doc.toString();
const shapeOf = (content: JSONContent) => editor.schema.nodeFromJSON(content).toString();
const selectImage = () => {
	let imagePos = -1;
	editor.state.doc.descendants((node, at) => {
		if (node.type.name === "image") imagePos = at;
	});
	editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, imagePos)));
};

describe("Moving a node-selected image item", () => {
	const openWithImage = (content: JSONContent) => open(content, [...listExtensions(), ImageStub]);

	test("moving a nested image item up swaps whole items and keeps the image selected", () => {
		openWithImage(doc(items([paragraph("a"), items([paragraph("n")], [image])])));
		selectImage();
		getMoveNode("Mod-ArrowUp").rules[0]({ editor } as never);
		expect(shape()).toBe(shapeOf(doc(items([paragraph("a"), items([image], [paragraph("n")])]))));
		expect(editor.state.selection).toBeInstanceOf(NodeSelection);
		expect((editor.state.selection as NodeSelection).node.type.name).toBe("image");
	});

	test("moving a nested image item down swaps whole items and keeps the image selected", () => {
		openWithImage(doc(items([paragraph("a"), items([image], [paragraph("n")])])));
		selectImage();
		getMoveNode("Mod-ArrowDown").rules[0]({ editor } as never);
		expect(shape()).toBe(shapeOf(doc(items([paragraph("a"), items([paragraph("n")], [image])]))));
		expect(editor.state.selection).toBeInstanceOf(NodeSelection);
		expect((editor.state.selection as NodeSelection).node.type.name).toBe("image");
	});

	test("moving a top-level image item down keeps the image selected", () => {
		openWithImage(doc(items([image], [paragraph("n")])));
		selectImage();
		getMoveNode("Mod-ArrowDown").rules[0]({ editor } as never);
		expect(shape()).toBe(shapeOf(doc(items([paragraph("n")], [image]))));
		expect((editor.state.selection as NodeSelection).node.type.name).toBe("image");
	});

	test("moving a top-level image item up keeps the image selected", () => {
		openWithImage(doc(items([paragraph("n")], [image])));
		selectImage();
		getMoveNode("Mod-ArrowUp").rules[0]({ editor } as never);
		expect(shape()).toBe(shapeOf(doc(items([image], [paragraph("n")]))));
		expect((editor.state.selection as NodeSelection).node.type.name).toBe("image");
	});
});
