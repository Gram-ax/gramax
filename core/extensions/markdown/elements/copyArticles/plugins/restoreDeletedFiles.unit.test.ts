import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import { restoreDeletedFiles } from "@ext/markdown/elements/copyArticles/plugins/restoreDeletedFiles";
import OnDeleteMark from "@ext/markdown/elements/onDocChange/OnDeleteMark";
import OnDeleteNode from "@ext/markdown/elements/onDocChange/OnDeleteNode";
import { deleteMarkFiles, deleteNodeFiles } from "@ext/markdown/elements/onDocChange/resourceDeletions";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import { Editor, Extension, Mark, Node } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { UndoRedo } from "@tiptap/extensions";
import { type Mark as PMMark, Node as PMNode } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";

const Picture = Node.create({
	name: "image",
	group: "block",
	atom: true,
	addAttributes: () => ({ src: {}, width: { default: null } }),
	renderHTML: () => ["img"],
});

const VideoBlock = Node.create({
	name: "video",
	group: "block",
	atom: true,
	addAttributes: () => ({ path: { default: null }, cover: { default: null } }),
	renderHTML: () => ["video"],
});

const File = Mark.create({
	name: "file",
	addAttributes: () => ({ resourcePath: {}, href: { default: null } }),
	renderHTML: () => ["a"],
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const articleBlocks = [
	{ type: "image", attrs: { src: "./img.png" } },
	{
		type: "paragraph",
		content: [
			{ type: "text", text: "see " },
			{ type: "text", text: "report", marks: [{ type: "file", attrs: { resourcePath: "./r.pdf" } }] },
		],
	},
];

/** `deleted` -- how long a deletion takes to reach the trash. */
const open = (blocks: object[] = articleBlocks, deleted: () => Promise<unknown> = () => Promise.resolve()) => {
	const resourceService = {
		deleteResource: jest.fn((src: string) => deleted().then(() => `trash:${src}`)),
		restoreResource: jest.fn(() => Promise.resolve(true)),
	} as unknown as ResourceServiceType;

	const editor: Editor = new Editor({
		element: document.createElement("div"),
		content: {
			type: "doc",
			content: [{ type: "paragraph", content: [{ type: "text", text: "Title" }] }, ...blocks],
		},
		extensions: [
			Document.extend({ content: "paragraph block+" }),
			Paragraph,
			Text,
			Picture,
			VideoBlock,
			File,
			UndoRedo,
			OnDeleteNode.configure({ onDeleteNodes: (nodes) => deleteNodeFiles(nodes, resourceService) }),
			OnDeleteMark.configure({ onDeleteMarks: (marks) => deleteMarkFiles(marks, resourceService) }),
			Extension.create({
				name: "restore",
				addProseMirrorPlugins: () => [
					new Plugin({
						appendTransaction: (transactions) => {
							restoreDeletedFiles(transactions, resourceService);
							return null;
						},
					}),
				],
			}),
		],
	});
	return { editor, resourceService };
};

const findPicture = (editor: Editor): PMNode => {
	let found: PMNode = null;
	editor.state.doc.descendants((node) => {
		if (node.type.name === "image") found = node;
	});
	return found;
};

const findFileMark = (editor: Editor): PMMark => {
	let found: PMMark;
	editor.state.doc.descendants((node) => {
		found ??= node.marks.find((mark) => mark.type.name === "file");
	});
	return found;
};

const deleteAllButTitle = (editor: Editor) =>
	editor.commands.deleteRange({ from: editor.state.doc.firstChild.nodeSize, to: editor.state.doc.content.size });

describe("Undo of a deleted file", () => {
	test("restores the files of a picture and an attachment at their own paths", async () => {
		const { editor, resourceService } = open();

		deleteAllButTitle(editor);
		editor.commands.undo();
		await flush();

		expect(resourceService.restoreResource).toHaveBeenCalledWith("./img.png");
		expect(resourceService.restoreResource).toHaveBeenCalledWith("./r.pdf");
		expect(findPicture(editor).attrs.src).toBe("./img.png");
	});

	test("restores a file only once its deletion reached the trash", async () => {
		let reachTrash: () => void;
		const inTrash = new Promise<void>((resolve) => {
			reachTrash = resolve;
		});
		const { editor, resourceService } = open(articleBlocks, () => inTrash);

		deleteAllButTitle(editor);
		editor.commands.undo();
		await flush();
		expect(resourceService.restoreResource).not.toHaveBeenCalled();

		reachTrash();
		await flush();
		expect(resourceService.restoreResource).toHaveBeenCalledWith("./img.png");
	});

	test("restores by the path, not by the node object: a history rebuilt from JSON brings the file back too", async () => {
		const { editor, resourceService } = open();
		const json = findPicture(editor).toJSON();

		deleteAllButTitle(editor);
		const at = editor.state.doc.firstChild.nodeSize;
		const rebuilt = PMNode.fromJSON(editor.schema, json);
		editor.view.dispatch(editor.state.tr.insert(at, rebuilt).setMeta("history$", { redo: false }));
		await flush();

		expect(resourceService.restoreResource).toHaveBeenCalledWith("./img.png");
	});

	test("restores the file of an attachment whose link alone was removed, as its delete button does", async () => {
		const { editor, resourceService } = open();
		const mark = findFileMark(editor);
		const end = editor.state.doc.content.size - 1;

		editor.commands.command(({ tr }) => {
			tr.removeMark(0, end, mark);
			return true;
		});
		await flush();
		expect(resourceService.deleteResource).toHaveBeenCalledWith("./r.pdf");
		editor.commands.undo();
		await flush();

		expect(resourceService.restoreResource).toHaveBeenCalledWith("./r.pdf");
	});
});

describe("Cover of a video", () => {
	const video = (cover: string) => ({ type: "video", attrs: { path: "./clip.mp4", cover } });
	const videoPos = (editor: Editor) => editor.state.doc.firstChild.nodeSize;
	const setCover = (editor: Editor, cover: string | null) =>
		editor.view.dispatch(editor.state.tr.setNodeAttribute(videoPos(editor), "cover", cover));
	const coverOf = (editor: Editor) => editor.state.doc.nodeAt(videoPos(editor)).attrs.cover;

	test("a replaced cover goes to the trash, and the one that replaced it stays", async () => {
		const { editor, resourceService } = open([video("./first.png")]);

		setCover(editor, "./second.png");
		setCover(editor, "./third.png");
		await flush();

		expect(jest.mocked(resourceService.deleteResource).mock.calls).toEqual([["./first.png"], ["./second.png"]]);
	});

	test("an undo of a removed cover takes its file back out of the trash", async () => {
		const { editor, resourceService } = open([video("./shot.png")]);

		setCover(editor, null);
		editor.commands.undo();
		await flush();

		expect(coverOf(editor)).toBe("./shot.png");
		expect(resourceService.restoreResource).toHaveBeenCalledWith("./shot.png");
	});

	test("a removed cover leaves its file to a picture of the article that shows it", async () => {
		const { editor, resourceService } = open([video("./img.png"), { type: "image", attrs: { src: "./img.png" } }]);

		setCover(editor, null);

		await flush();
		expect(resourceService.deleteResource).not.toHaveBeenCalled();
	});

	test("the cover of a deleted block goes to the trash and comes back with the block", async () => {
		const { editor, resourceService } = open([video("./shot.png")]);

		deleteAllButTitle(editor);
		await flush();
		expect(resourceService.deleteResource).toHaveBeenCalledWith("./shot.png");
		editor.commands.undo();
		await flush();

		expect(resourceService.restoreResource).toHaveBeenCalledWith("./shot.png");
	});
});
