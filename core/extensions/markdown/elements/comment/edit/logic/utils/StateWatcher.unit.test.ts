import Comment from "@ext/markdown/elements/comment/edit/model/comment";
import Drawio from "@ext/markdown/elements/drawio/edit/model/drawio";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import { Editor, Node as TiptapNode } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";

describe("Comment State Watcher", () => {
	let editor: Editor;
	let onMarkAdded: jest.Mock;
	let onMarkDeleted: jest.Mock;

	beforeEach(() => {
		onMarkAdded = jest.fn();
		onMarkDeleted = jest.fn();
		editor = new Editor({
			content: "<p>test</p><drawio-react-component src='test'></drawio-react-component>",
			extensions: [
				Document,
				Drawio,
				Paragraph,
				Text,
				Comment.configure({
					onMarkAdded,
					onMarkDeleted,
				}),
			],
		});

		// @ts-expect-error editor is not typed
		editor.extensionManager.extensions[1].editor = editor;
		// @ts-expect-error type is not typed
		editor.extensionManager.extensions[1].type = editor.schema.marks.comment;
	});

	it("add comment position", () => {
		const { state, view } = editor;
		const commentId = "c1";
		const mark = editor.schema.marks.comment.create({ id: commentId });
		const tr = state.tr.addMark(1, 5, mark);
		view.dispatch(tr);

		const positions = editor.storage.comment.positions.get(commentId);
		expect(positions).toBeDefined();
		expect(positions[0].from).toBe(1);
		expect(positions[0].to).toBe(5);
		expect(onMarkAdded).toHaveBeenCalledWith(commentId, positions);
	});

	it("delete comment position", () => {
		const { state, view } = editor;
		const commentId = "c2";
		const mark = editor.schema.marks.comment.create({ id: commentId });
		let tr = state.tr.addMark(1, 5, mark);
		view.dispatch(tr);
		tr = view.state.tr.removeMark(1, 5, editor.schema.marks.comment);
		view.dispatch(tr);

		const positions = editor.storage.comment.positions.get(commentId);
		expect(positions).toBeUndefined();
		const calls = onMarkDeleted.mock.calls;
		expect(calls.length).toBeGreaterThan(0);
		const [deletedId, deletedPositions] = calls[0];
		expect(deletedId).toBe(commentId);
		expect(Array.isArray(deletedPositions)).toBe(true);
		if (deletedPositions.length > 0) {
			expect(deletedPositions[0]).toHaveProperty("from");
			expect(deletedPositions[0]).toHaveProperty("to");
		}
	});

	it("add block comment through AttrStep", () => {
		const { state, view } = editor;
		const commentId = "block1";
		let pos = 0;
		state.doc.descendants((node, position) => {
			if (node.type.name === "drawio" && pos === 0) {
				pos = position;
			}
		});
		const node = state.doc.nodeAt(pos);
		const tr = state.tr.setNodeAttribute(pos, "comment", { id: commentId });
		view.dispatch(tr);

		const positions = editor.storage.comment.positions.get(commentId);
		expect(positions).toBeDefined();
		expect(positions[0].from).toBe(pos);
		expect(positions[0].to).toBe(pos + node.nodeSize);
		expect(onMarkAdded).toHaveBeenCalledWith(commentId, positions);
	});

	it("delete block comment through AttrStep", () => {
		const { state, view } = editor;
		const commentId = "block2";
		let pos = 0;
		state.doc.descendants((node, position) => {
			if (node.type.name === "drawio" && pos === 0) {
				pos = position;
			}
		});
		let tr = state.tr.setNodeAttribute(pos, "comment", { id: commentId });
		view.dispatch(tr);
		tr = view.state.tr.setNodeAttribute(pos, "comment", null);
		view.dispatch(tr);

		const positions = editor.storage.comment.positions.get(commentId);
		expect(positions).toBeUndefined();
		const calls = onMarkDeleted.mock.calls;
		expect(calls.length).toBeGreaterThan(0);
		const [deletedId, deletedPositions] = calls[calls.length - 1];
		expect(deletedId).toBe(commentId);
		if (deletedPositions.length > 0) {
			expect(deletedPositions[0]).toHaveProperty("from");
			expect(deletedPositions[0]).toHaveProperty("to");
		}
	});

	it("correctly works with multiple comments", () => {
		const { state, view } = editor;
		const mark1 = editor.schema.marks.comment.create({ id: "c1" });
		const mark2 = editor.schema.marks.comment.create({ id: "c2" });
		view.dispatch(state.tr.addMark(1, 3, mark1));
		view.dispatch(view.state.tr.addMark(3, 5, mark2));

		const pos1 = editor.storage.comment.positions.get("c1");
		const pos2 = editor.storage.comment.positions.get("c2");

		expect(pos1).toBeDefined();
		expect(pos2).toBeDefined();
		expect(pos1[0].from).toBe(1);
		expect(pos1[0].to).toBe(3);
		expect(pos2[0].from).toBe(3);
		expect(pos2[0].to).toBe(5);
	});

	it("onMarkDeleted is not called if comment is not deleted", () => {
		const { state, view } = editor;
		const commentId = "notDeleted";
		const mark = editor.schema.marks.comment.create({ id: commentId });
		view.dispatch(state.tr.addMark(1, 5, mark));
		expect(onMarkDeleted).not.toHaveBeenCalled();
	});
});

describe("an article that already holds comments shows them without waiting for an edit", () => {
	/** what the editor is handed when an article is opened, or reopened after the markdown dialog */
	const openWith = (attrs: Record<string, unknown>) =>
		new Editor({
			content: { type: "doc", content: [{ type: "drawio", attrs }] },
			extensions: [Document, Drawio, Paragraph, Text, Comment],
		});

	test("a block commented in the file is registered as soon as the article opens", () => {
		const editor = openWith({ src: "test", comment: { id: "c9" } });

		expect(editor.storage.comment.positions.get("c9")).toBeDefined();
	});

	test("a block with no comment registers nothing", () => {
		const editor = openWith({ src: "test" });

		expect(editor.storage.comment.positions.size).toBe(0);
	});

	type ClassDecoration = { type?: { attrs?: { class?: string } } };
	type DecorationLookup = { find?: () => ClassDecoration[] };

	/** the outline in ProseMirror.css hangs off this class; without it a stored comment shows nothing */
	const hasCommentDecorations = (editor: Editor) =>
		editor.state.plugins.flatMap((plugin) => {
			const set = plugin.props?.decorations?.call(plugin, editor.state) as DecorationLookup;
			if (typeof set?.find !== "function") return [];
			return set.find().filter((d) => d.type?.attrs?.class?.includes("has-comment"));
		});

	test("an opened article outlines the block that carries a comment", () => {
		const editor = openWith({ src: "test", comment: { id: "c9" } });

		expect(hasCommentDecorations(editor).length).toBe(1);
	});

	test("a block comment survives the content being replaced wholesale", () => {
		const editor = openWith({ src: "test" });

		editor.commands.setContent({
			type: "doc",
			content: [{ type: "drawio", attrs: { src: "test", comment: { id: "c9" } } }],
		});

		expect(editor.storage.comment.positions.get("c9")).toBeDefined();
	});
});

describe("a comment removed from a block stops being tracked", () => {
	/** every commentable block shipped before this epic was a leaf; a note and a code block are not */
	const CodeBlock = TiptapNode.create({
		name: "code_block",
		group: "block",
		content: "text*",
		marks: "",
		code: true,
		addAttributes: () => ({ comment: { default: { id: null } } }),
		parseHTML: () => [{ tag: "pre" }],
		renderHTML: () => ["pre", ["code", 0]],
	});

	const openCommentedCodeBlock = (onMarkDeleted: jest.Mock) =>
		new Editor({
			content: {
				type: "doc",
				content: [
					{
						type: "code_block",
						attrs: { comment: { id: "c9" } },
						content: [{ type: "text", text: "bun run" }],
					},
				],
			},
			extensions: [Document, CodeBlock, Paragraph, Text, Comment.configure({ onMarkDeleted })],
		});

	test("a non-leaf block loses its position when its comment attribute is cleared", () => {
		const editor = openCommentedCodeBlock(jest.fn());
		expect(editor.state.doc.firstChild.nodeSize).toBeGreaterThan(1);

		editor.view.dispatch(editor.state.tr.setNodeAttribute(0, "comment", undefined));

		expect(editor.storage.comment.positions.get("c9")).toBeUndefined();
	});

	test("clearing it reports the deletion, so the body can leave the yaml", () => {
		const onMarkDeleted = jest.fn();
		const editor = openCommentedCodeBlock(onMarkDeleted);

		editor.view.dispatch(editor.state.tr.setNodeAttribute(0, "comment", undefined));

		expect(onMarkDeleted).toHaveBeenCalledWith("c9", []);
	});

	test("it is still forgotten when an earlier step in the same transaction moved the block", () => {
		const onMarkDeleted = jest.fn();
		const editor = new Editor({
			content: {
				type: "doc",
				content: [
					{ type: "paragraph", content: [{ type: "text", text: "a" }] },
					{
						type: "code_block",
						attrs: { comment: { id: "c9" } },
						content: [{ type: "text", text: "code" }],
					},
				],
			},
			extensions: [Document, CodeBlock, Paragraph, Text, Comment.configure({ onMarkDeleted })],
		});

		// typing in the paragraph shifts the block, so the attr step speaks a different coordinate system
		const tr = editor.state.tr.insertText("xx", 1);
		let blockPos = -1;
		tr.doc.descendants((node, pos) => {
			if (node.type.name === "code_block") blockPos = pos;
		});
		tr.setNodeAttribute(blockPos, "comment", undefined);
		editor.view.dispatch(tr);

		expect(editor.storage.comment.positions.get("c9")).toBeUndefined();
		expect(onMarkDeleted).toHaveBeenCalledWith("c9", []);
	});

	test("an unrelated attribute change leaves the comment where it is", () => {
		const editor = openCommentedCodeBlock(jest.fn());

		editor.view.dispatch(editor.state.tr.setNodeAttribute(0, "comment", { id: "c9" }));

		expect(editor.storage.comment.positions.get("c9")).toBeDefined();
	});
});
