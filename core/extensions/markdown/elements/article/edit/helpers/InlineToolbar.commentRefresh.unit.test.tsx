import {
	subscribeToInlineToolbarChanges,
	useShouldShowInlineToolbar,
} from "@ext/markdown/core/edit/logic/hooks/useShouldShowInlineToolbar";
import { getBlockToolbarRegistry } from "@ext/markdown/elements/article/edit/helpers/BlockToolbarRegistry";
import { InlineToolbar } from "@ext/markdown/elements/article/edit/helpers/InlineToolbar";
import Comment from "@ext/markdown/elements/comment/edit/model/comment";
import { act, render } from "@testing-library/react/pure";
import { Editor, Node } from "@tiptap/core";
import Document from "@tiptap/extension-document";

jest.mock("@core-ui/hooks/useMediaQuery", () => () => false);

const PolicyToolbar = ({ editor }: { editor: Editor }) => {
	const shouldShow = useShouldShowInlineToolbar();
	return <InlineToolbar editor={editor} refreshOn={subscribeToInlineToolbarChanges} shouldShow={shouldShow} />;
};

const mockShow = jest.fn();
const mockHide = jest.fn();
let mockMenuElement: HTMLElement;

jest.mock("tippy.js", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker.
	__esModule: true,
	default: (_target: HTMLElement, options: { content: HTMLElement }) => {
		mockMenuElement = options.content;
		return { show: mockShow, hide: mockHide, setProps: jest.fn(), destroy: jest.fn() };
	},
}));
jest.mock("@ext/markdown/elements/article/edit/helpers/InlineEditPanel", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker.
	__esModule: true,
	default: () => <button type="button">Image actions</button>,
}));

const Paragraph = Node.create({
	name: "paragraph",
	group: "block",
	content: "inline*",
	renderHTML: () => ["p", 0],
});
const Text = Node.create({ name: "text", group: "inline" });

const ImageNode = Node.create({
	name: "image",
	group: "block",
	atom: true,
	renderHTML: () => ["img", { alt: "Picture" }],
});

const setup = () => {
	const element = document.createElement("div");
	document.body.append(element);
	const editor = new Editor({
		element,
		extensions: [Document, Paragraph, Text, ImageNode, Comment],
		content: {
			type: "doc",
			content: [
				{
					type: "paragraph",
					content: [{ type: "text", text: "Alpha", marks: [{ type: "comment", attrs: { id: "c1" } }] }],
				},
				{ type: "image" },
			],
		},
	});
	getBlockToolbarRegistry(editor).set(Symbol("image"), {
		getPos: () => editor.state.doc.firstChild.nodeSize,
		actions: "Image actions",
	});
	const component = render(<PolicyToolbar editor={editor} />);
	const selectImage = () => editor.commands.setNodeSelection(editor.state.doc.firstChild.nodeSize);
	return { editor, component, selectImage, element };
};

let ctx: ReturnType<typeof setup>;

beforeEach(() => {
	jest.clearAllMocks();
	mockMenuElement = null;
	ctx = setup();
});

afterEach(() => {
	// Tippy detaches the React-owned menu; return it before React unmounts its test double.
	if (mockMenuElement) ctx.component.container.append(mockMenuElement);
	ctx.component.unmount();
	ctx.editor.destroy();
	ctx.element.remove();
});

test("closing another comment restores the selected image toolbar without changing the document or selection", () => {
	act(() => {
		ctx.editor.commands.openComment("c1", { from: 1, to: 6 });
		ctx.selectImage();
	});
	const previous = ctx.editor.state;
	mockShow.mockClear();

	act(() => {
		ctx.editor.commands.closeComment();
	});

	expect(ctx.editor.storage.comment.openedComment).toBeNull();
	expect(ctx.editor.state.doc.eq(previous.doc)).toBe(true);
	expect(ctx.editor.state.selection.eq(previous.selection)).toBe(true);
	expect(mockShow).toHaveBeenCalledTimes(1);
});

test("opening another comment hides the selected image toolbar without changing the document or selection", () => {
	act(() => {
		ctx.selectImage();
	});
	const previous = ctx.editor.state;
	mockHide.mockClear();

	act(() => {
		ctx.editor.commands.openComment("c1", { from: 1, to: 6 });
	});

	expect(ctx.editor.state.doc.eq(previous.doc)).toBe(true);
	expect(ctx.editor.state.selection.eq(previous.selection)).toBe(true);
	expect(mockHide).toHaveBeenCalledTimes(1);
});

test("hovering a comment leaves the visible image toolbar alone", () => {
	act(() => {
		ctx.selectImage();
	});
	mockShow.mockClear();
	mockHide.mockClear();

	act(() => {
		ctx.editor.commands.hoverComment("c1");
	});

	expect(mockShow).not.toHaveBeenCalled();
	expect(mockHide).not.toHaveBeenCalled();
});
