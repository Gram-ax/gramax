import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { InlineToolbar } from "@ext/markdown/elements/article/edit/helpers/InlineToolbar";
import imageHandlePaste from "@ext/markdown/elements/image/edit/logic/imageHandlePaste";
import { validContentNode } from "@ext/workspace/layout/validateContentWidget";
import { validateWidget } from "@ext/workspace/layout/validateWidget";
import type { ContentNode, ContentWidgetLayoutItem } from "@ext/workspace/WorkspaceConfig";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Editor, getSchema } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
import { columnResizingPluginKey } from "prosemirror-tables";
import { useHomepageLayoutStore } from "../../store/homepageLayoutStore";
import { getContentExtensions } from "./contentExtensions";
import { useTextBlockEditor } from "./TextBlockEditorContext";
import { TextBlockTestHost } from "./TextBlockTestHost";
import WidgetContentEditor from "./WidgetContentEditor";

test("the widget supports article nodes while rejecting raw HTML component payloads", () => {
	const schema = getSchema(getContentExtensions(true));
	const unsupported = Object.values(schema.nodes)
		.filter(
			(type) =>
				!validContentNode({
					type: type.name,
					attrs: { level: 2, src: "https://example.org/image.png", path: "https://example.org/video.mp4" },
					...(type.name === "text" ? { text: "Text" } : {}),
				}),
		)
		.map((type) => type.name);
	expect(unsupported.sort()).toEqual(["blockHtmlTagComponent", "inlineHtmlTagComponent", "scenario", "step"]);
});

test("tabs render without an article and hide editing controls in read mode", async () => {
	const value: ContentWidgetLayoutItem = {
		type: "widget",
		widget: "content",
		id: "tabs-read",
		w: 2,
		h: 4,
		props: {
			document: {
				type: "doc",
				content: [
					{
						type: "tabs",
						attrs: { childAttrs: [{ name: "First tab", idx: 0 }] },
						content: [
							{
								type: "tab",
								attrs: { name: "First tab", idx: 0 },
								content: [{ type: "paragraph", content: [{ type: "text", text: "Tab body" }] }],
							},
						],
					},
				],
			},
		},
	};
	const view = render(<WidgetContentEditor widget={value} />, { wrapper: TextBlockTestHost });
	expect(await screen.findByText("Tab body")).toBeTruthy();
	expect(view.container.querySelector('[data-qa="qa-add-tab"]')).toBeNull();
	expect(view.container.querySelector('[data-qa="qa-delete-tabs"]')).toBeNull();
});

jest.mock("@ext/markdown/elements/link/edit/logic/LinkHoverTooltipManager", () => ({
	LinkHoverTooltipManager: jest.fn(),
}));
jest.mock("@ext/markdown/elements/article/edit/helpers/InlineToolbar", () => ({ InlineToolbar: jest.fn(() => null) }));
jest.mock("@ext/markdown/elements/image/edit/logic/imageHandlePaste");
afterEach(() => jest.restoreAllMocks());
jest.mock("@ext/markdown/elements/link/edit/components/LinkMenu/InlineLinkMenu", () => ({
	InlineLinkMenu: () => null,
}));
jest.mock("../../hooks/useHomeLayoutBackend", () => ({ useHomeLayoutBackend: () => ({ isCloudWorkspace: false }) }));

const widget = (): ContentWidgetLayoutItem => ({
	type: "widget",
	id: "12345678-1234-1234-1234-123456789abc",
	w: 2,
	h: 4,
	widget: "content",
	props: {
		document: {
			type: "doc",
			content: [
				{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Welcome" }] },
				{
					type: "paragraph",
					content: [
						{
							type: "text",
							text: "Read",
							marks: [{ type: "link", attrs: { href: "https://example.com" } }],
						},
					],
				},
				{ type: "image", attrs: { src: `resources/${"a".repeat(64)}/team.png`, alt: "Team" } },
				{
					type: "bulletList",
					content: [
						{
							type: "listItem",
							content: [{ type: "paragraph", content: [{ type: "text", text: "Start here" }] }],
						},
					],
				},
			],
		},
	},
});

test("mixed content survives serialization and displays in read mode", async () => {
	const value = widget();
	const schema = getSchema(getContentExtensions(true));
	const doc = Node.fromJSON(schema, value.props.document);
	doc.check();
	expect(Node.fromJSON(schema, doc.toJSON()).eq(doc)).toBe(true);
	render(<WidgetContentEditor widget={value} />, { wrapper: TextBlockTestHost });
	expect(screen.getByRole("heading", { name: "Welcome" })).toBeTruthy();
	expect(screen.getByRole("link", { name: "Read" }).getAttribute("href")).toBe("https://example.com");
	expect((await screen.findByAltText("Team")).getAttribute("src")).toBe("blob:picture");
	expect(screen.getByRole("listitem").textContent).toBe("Start here");
	expect(screen.getByRole("textbox").getAttribute("contenteditable")).toBe("false");
});

test("classic GES opens old pictures and blocks attachment paste and drop while preserving pasted text", async () => {
	jest.spyOn(WorkspaceService, "current").mockReturnValue({
		path: "workspace",
		name: "GES",
		enterprise: { gesUrl: "https://ges.example" },
	});
	const value = widget();
	const view = render(<WidgetContentEditor widget={value} />, { wrapper: TextBlockTestHost });
	expect(await screen.findByAltText("Team")).toBeTruthy();
	expect(screen.getByRole("textbox").getAttribute("contenteditable")).toBe("false");

	const update = jest.fn();
	view.rerender(<WidgetContentEditor edit={{ selected: true, error: null, update }} widget={value} />);
	expect(await screen.findByAltText("Team")).toBeTruthy();
	const props = jest.mocked(InlineToolbar).mock.lastCall[0];
	expect(props.buttons).toEqual({ inlineGroup: { file: false } });
	const { editor } = props;
	expect(editor.extensionManager.extensions.map(({ name }) => name)).not.toContain("fileHandler");
	expect(editor.extensionManager.extensions.map(({ name }) => name)).not.toContain("copyMsO");
	const textbox = screen.getByRole("textbox");
	const files = [new File(["png"], "clipboard.png", { type: "image/png" })];
	expect(fireEvent.paste(textbox, { clipboardData: { files, getData: () => "" } })).toBe(false);
	expect(
		fireEvent.paste(textbox, {
			clipboardData: {
				files,
				getData: (type: string) =>
					type === "text/html" ? '<p><img src="data:image/png;base64,cG5n"></p>' : "",
			},
		}),
	).toBe(false);
	expect(fireEvent.drop(textbox, { dataTransfer: { files } })).toBe(false);
	expect(imageHandlePaste).not.toHaveBeenCalled();
	expect(update).not.toHaveBeenCalled();

	fireEvent.paste(textbox, {
		clipboardData: {
			files,
			getData: (type: string) =>
				({
					"text/html":
						'<p><strong>Pasted text</strong> <gr-file resourcepath="./old.txt">file label</gr-file></p><image-react-component src="./clipboard.png"></image-react-component>',
					"text/plain": "Pasted text file label",
				})[type] ?? "",
		},
	});
	expect(screen.getByText("Pasted text").tagName).toBe("STRONG");
	expect(textbox.textContent).toContain("file label");
	expect(textbox.querySelector("gr-file")).toBeNull();
	expect(textbox.querySelectorAll("img")).toHaveLength(1);
	expect(update).toHaveBeenCalled();
});

test("changes heading in place and restores externally supplied content", () => {
	const update = jest.fn();
	const value = widget();
	const edit = { selected: true, error: null, update };
	const view = render(<WidgetContentEditor edit={edit} widget={value} />, { wrapper: TextBlockTestHost });
	fireEvent.click(screen.getByTestId("tb-heading-2"));
	expect(update).toHaveBeenCalled();
	const restored = {
		...value,
		props: {
			document: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Restored" }] }] },
		},
	};
	act(() => view.rerender(<WidgetContentEditor edit={edit} widget={restored} />));
	expect(screen.getByRole("textbox").textContent).toBe("Restored");
});

test("a single click can edit text while pointer presses reach the widget drag sensor", () => {
	const onPointerDown = jest.fn();
	const onKeyDown = jest.fn();
	render(
		<div onKeyDown={onKeyDown} onPointerDown={onPointerDown}>
			<WidgetContentEditor edit={{ selected: true, error: null, update: jest.fn() }} widget={widget()} />
		</div>,
		{ wrapper: TextBlockTestHost },
	);
	const textbox = screen.getByRole("textbox");
	fireEvent.pointerDown(textbox);
	fireEvent.click(textbox);
	expect(onPointerDown).toHaveBeenCalledTimes(1);
	expect(textbox.getAttribute("contenteditable")).toBe("true");
	fireEvent.keyDown(textbox, { key: " ", code: "Space" });
	expect(onKeyDown).not.toHaveBeenCalled();
});

test("resizing a table column keeps pointer events away from the widget drag sensor", () => {
	let editor: Editor;
	const CaptureEditor = () => {
		const current = useTextBlockEditor().editor;
		if (current) editor = current;
		return null;
	};
	const onPointerDown = jest.fn();
	render(
		<>
			<CaptureEditor />
			<div onPointerDown={onPointerDown}>
				<WidgetContentEditor edit={{ selected: true, error: null, update: jest.fn() }} widget={widget()} />
			</div>
		</>,
		{ wrapper: TextBlockTestHost },
	);
	act(() => {
		editor.commands.insertTable({ rows: 2, cols: 2, withHeaderRow: false });
		editor.view.dispatch(editor.state.tr.setMeta(columnResizingPluginKey, { setHandle: 2 }));
	});
	const cell = screen.getAllByRole("cell")[0];
	const event = new Event("pointerdown", { bubbles: true, cancelable: true });
	fireEvent(cell, event);
	expect(onPointerDown).not.toHaveBeenCalled();
	expect(event.defaultPrevented).toBe(false);
	act(() => editor.view.dispatch(editor.state.tr.setMeta(columnResizingPluginKey, { setHandle: -1 })));
	fireEvent.pointerDown(cell);
	expect(onPointerDown).toHaveBeenCalledTimes(1);
});

test("article table commands create editable tables that survive save and reload", () => {
	const editor = new Editor({
		extensions: getContentExtensions(true),
		content: { type: "doc", content: [{ type: "paragraph" }] },
	});
	expect(editor.commands.insertTable({ rows: 2, cols: 2, withHeaderRow: false })).toBe(true);
	expect(editor.commands.addRowAfter()).toBe(true);
	const json = editor.getJSON();
	expect(validateWidget({ ...widget(), props: { document: json as ContentNode } })).toBeNull();
	const schema = getSchema(getContentExtensions(true));
	const restored = Node.fromJSON(schema, json);
	restored.check();
	expect(restored.firstChild.type.name).toBe("table");
	expect(restored.firstChild.childCount).toBe(3);
	editor.destroy();
});

test("inserts and displays the article table inside a text block", async () => {
	const update = jest.fn();
	const value = { ...widget(), props: { document: { type: "doc", content: [{ type: "paragraph" }] } } };
	render(<WidgetContentEditor edit={{ selected: true, error: null, update }} widget={value} />, {
		wrapper: TextBlockTestHost,
	});
	fireEvent.click(screen.getByTestId("tb-table"));
	expect(await screen.findByTestId("table")).toBeTruthy();
	expect(update).toHaveBeenCalled();
});

jest.mock("@ext/markdown/elements/image/edit/components/ImageComponent", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker.
	__esModule: true,
	default: ({ node }) => {
		const { NodeViewWrapper } = jest.requireActual("@tiptap/react");
		return (
			<NodeViewWrapper>
				<img alt={node.attrs.alt} src="blob:picture" />
			</NodeViewWrapper>
		);
	},
}));

describe("a block that ends the document", () => {
	const onlyImage = (): ContentWidgetLayoutItem => ({
		...widget(),
		props: {
			document: {
				type: "doc",
				content: [{ type: "image", attrs: { src: `resources/${"a".repeat(64)}/team.png`, alt: "Team" } }],
			},
		},
	});
	const renderWith = (edit?: { selected: boolean; error: null; update: () => void }) => {
		const captured: { editor?: Editor } = {};
		const CaptureEditor = () => {
			const current = useTextBlockEditor().editor;
			if (current) captured.editor = current;
			return null;
		};
		render(
			<>
				<CaptureEditor />
				<WidgetContentEditor edit={edit} widget={onlyImage()} />
			</>,
			{ wrapper: TextBlockTestHost },
		);
		return captured;
	};

	test("is followed by an empty paragraph to type in while the block is edited", () => {
		const captured = renderWith({ selected: true, error: null, update: jest.fn() });
		act(() => captured.editor.view.dispatch(captured.editor.state.tr));
		expect(captured.editor.state.doc.childCount).toBe(2);
		expect(captured.editor.state.doc.lastChild.type.name).toBe("paragraph");
	});

	test("stays the only node when the block is only read", () => {
		const captured = renderWith();
		act(() => captured.editor.view.dispatch(captured.editor.state.tr));
		expect(captured.editor.state.doc.childCount).toBe(1);
	});
});

describe("embedded video pointer events across view and edit modes", () => {
	const ALLOW_EMBEDDED_POINTER_EVENTS = "[&_.ProseMirror_.focus-pointer-events]:!pointer-events-auto";

	const videoWidget = (): ContentWidgetLayoutItem => ({
		...widget(),
		id: "video-pointer-events",
		props: {
			document: {
				type: "doc",
				content: [
					{
						type: "video",
						attrs: { path: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", title: "" },
					},
				],
			},
		},
	});

	afterEach(() => {
		act(() => useHomepageLayoutStore.setState({ editScope: null }));
	});

	test("allows clicks on embedded video only outside homepage edit mode", () => {
		const value = videoWidget();
		const update = jest.fn();

		const view = render(<WidgetContentEditor widget={value} />, { wrapper: TextBlockTestHost });
		const editorWrapper = () => view.container.querySelector(".article-body") as HTMLElement;

		// View mode (both own and shared widgets): iframe is inside .ProseMirror and clickable on first click.
		expect(view.container.querySelector(".ProseMirror .focus-pointer-events")).toBeTruthy();
		expect(editorWrapper().className.split(/\s+/)).toContain(ALLOW_EMBEDDED_POINTER_EVENTS);

		// Edit mode, shared widget (edit = undefined): pointer-events stay none so dragging works over video.
		act(() => useHomepageLayoutStore.setState({ editScope: "personal" }));
		expect(editorWrapper().className.split(/\s+/)).not.toContain(ALLOW_EMBEDDED_POINTER_EVENTS);

		// Edit mode, own widget unselected and selected: override stays off; ProseMirror controls pointer events.
		view.rerender(<WidgetContentEditor edit={{ selected: false, error: null, update }} widget={value} />);
		expect(editorWrapper().className.split(/\s+/)).not.toContain(ALLOW_EMBEDDED_POINTER_EVENTS);
		view.rerender(<WidgetContentEditor edit={{ selected: true, error: null, update }} widget={value} />);
		expect(editorWrapper().className.split(/\s+/)).not.toContain(ALLOW_EMBEDDED_POINTER_EVENTS);

		// Leaving edit mode restores first-click video interaction.
		act(() => useHomepageLayoutStore.setState({ editScope: null }));
		view.rerender(<WidgetContentEditor widget={value} />);
		expect(editorWrapper().className.split(/\s+/)).toContain(ALLOW_EMBEDDED_POINTER_EVENTS);
	});

	test("sets data-iseditable only while an editable text widget is selected", () => {
		const value = videoWidget();
		const update = jest.fn();

		const view = render(<WidgetContentEditor widget={value} />, { wrapper: TextBlockTestHost });
		const editorWrapper = () => view.container.querySelector(".article-body") as HTMLElement;

		expect(editorWrapper().getAttribute("data-iseditable")).toBe("false");

		act(() => useHomepageLayoutStore.setState({ editScope: "personal" }));
		expect(editorWrapper().getAttribute("data-iseditable")).toBe("false");

		view.rerender(<WidgetContentEditor edit={{ selected: false, error: null, update }} widget={value} />);
		expect(editorWrapper().getAttribute("data-iseditable")).toBe("false");

		view.rerender(<WidgetContentEditor edit={{ selected: true, error: null, update }} widget={value} />);
		expect(editorWrapper().getAttribute("data-iseditable")).toBe("true");

		view.rerender(<WidgetContentEditor edit={{ selected: false, error: null, update }} widget={value} />);
		expect(editorWrapper().getAttribute("data-iseditable")).toBe("false");
	});
});
