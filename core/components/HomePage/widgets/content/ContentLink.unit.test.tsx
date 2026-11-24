import ButtonStateService from "@core-ui/ContextServices/ButtonStateService/ButtonStateService";
import InlineMenuGroup from "@ext/markdown/core/edit/components/Menu/Groups/Inline";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { GlassToolbar } from "@ui-kit/GlassToolbar";
import type { ReactNode } from "react";
import { useTextBlockEditor } from "./TextBlockEditorContext";
import { TextBlockTestHost } from "./TextBlockTestHost";
import WidgetContentEditor from "./WidgetContentEditor";

let mockEditor: Editor | null;
const EditorProbe = () => {
	mockEditor = useTextBlockEditor().editor;
	return null;
};
const InlineLinkButton = () => {
	const { editor } = useTextBlockEditor();
	return editor ? (
		<ButtonStateService.Provider editor={editor}>
			<GlassToolbar>
				<InlineMenuGroup
					buttons={{
						code: false,
						comment: false,
						discuss: false,
						file: false,
						fragmentLink: false,
						prettify: false,
					}}
					editor={editor}
					onClick={() => {}}
				/>
			</GlassToolbar>
		</ButtonStateService.Provider>
	) : null;
};
const Wrapper = ({ children }: { children: ReactNode }) => (
	<TextBlockTestHost withToolbar={false}>
		{children}
		<EditorProbe />
		<InlineLinkButton />
	</TextBlockTestHost>
);
beforeAll(() => {
	// jsdom has no text layout; the real bubble menu needs selection geometry.
	Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
	Range.prototype.getBoundingClientRect = () => document.createElement("span").getBoundingClientRect();
});
jest.mock("@core-ui/hooks/useMediaQuery", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest's ES module marker
	__esModule: true,
	default: () => true,
}));
jest.mock("@ext/markdown/elements/article/edit/helpers/InlineToolbar", () => ({ InlineToolbar: () => null }));
jest.mock("@ext/markdown/elements/link/edit/logic/LinkHoverTooltipManager", () => ({
	LinkHoverTooltipManager: jest.fn(),
}));
jest.mock("../../hooks/useHomeLayoutBackend", () => ({ useHomeLayoutBackend: () => ({ isCloudWorkspace: false }) }));
// Exercise the actual link-menu lifecycle without network-backed article suggestions.
jest.mock("@ext/markdown/elements/link/edit/components/LinkMenu/LinkMenu", () => ({
	LinkMenu: ({
		mark,
		onUpdate,
	}: {
		mark: unknown;
		onUpdate: (relative: string, href: string, mark: unknown) => void;
	}) => (
		<button onClick={() => onUpdate("https://example.com", "https://example.com", mark)} type="button">
			Apply address
		</button>
	),
}));

test.each(["button", "shortcut"])("makes selected text a link using the inline %s", async (method) => {
	const update = jest.fn();
	const view = render(
		<WidgetContentEditor
			edit={{ selected: true, error: null, update }}
			widget={{
				type: "widget",
				widget: "content",
				id: "link-test",
				w: 2,
				h: 4,
				props: {
					document: {
						type: "doc",
						content: [{ type: "paragraph", content: [{ type: "text", text: "Read more" }] }],
					},
				},
			}}
		/>,
		{ wrapper: Wrapper },
	);
	await waitFor(() => expect(mockEditor).toBeTruthy());
	act(() => {
		mockEditor?.commands.setTextSelection({ from: 1, to: 10 });
	});
	if (method === "button")
		fireEvent.click(
			await waitFor(
				() => document.querySelector('[data-qa="link-button"]') ?? Promise.reject(new Error("no link button")),
			),
		);
	else fireEvent.keyDown(screen.getByRole("textbox"), { key: "k", code: "KeyK", ctrlKey: true });
	const apply = await screen.findByRole("button", { name: "Apply address" });
	expect(view.container.contains(apply)).toBe(false);
	expect(apply.closest("[data-widget-popover]")).toBeTruthy();
	fireEvent.click(apply);
	await waitFor(() =>
		expect(screen.getByRole("link", { name: "Read more" }).getAttribute("href")).toBe("https://example.com"),
	);
	fireEvent.keyDown(apply, { key: "Escape" });
	expect(screen.getByRole("link", { name: "Read more" }).getAttribute("href")).toBe("https://example.com");
	expect(update).toHaveBeenCalled();
});
