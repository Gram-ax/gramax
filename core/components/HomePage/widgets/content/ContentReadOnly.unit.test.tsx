import type { ContentWidgetLayoutItem } from "@ext/workspace/WorkspaceConfig";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TextBlockTestHost } from "./TextBlockTestHost";
import WidgetContentEditor from "./WidgetContentEditor";

jest.mock("@ext/markdown/elements/article/edit/helpers/InlineToolbar", () => ({ InlineToolbar: () => null }));
jest.mock("@ext/markdown/elements/link/edit/components/LinkMenu/InlineLinkMenu", () => ({
	InlineLinkMenu: () => null,
}));
jest.mock("@ext/markdown/elements/link/edit/logic/LinkHoverTooltipManager", () => ({
	LinkHoverTooltipManager: jest.fn(),
}));
// jsdom cannot decode images; keep the actual image node view, renderer and resize handle.
jest.mock("@ext/markdown/elements/image/render/hooks/useImageDecoded", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker.
	__esModule: true,
	default: () => true,
}));
jest.mock("@core-ui/ContextServices/ResourceService/hooks/useGetResource", () => ({ useGetResource: () => {} }));

const widget: ContentWidgetLayoutItem = {
	type: "widget",
	widget: "content",
	id: "readonly-image",
	w: 2,
	h: 4,
	props: {
		document: {
			type: "doc",
			content: [
				{
					type: "image",
					attrs: {
						src: "resources/picture.png",
						alt: "Picture",
						title: "Image caption",
						width: "400px",
						height: "300px",
						scale: 50,
					},
				},
				{ type: "paragraph", content: [{ type: "text", text: "Body" }] },
			],
		},
	},
};

test("read mode exposes no image resize handle and captions cannot write", async () => {
	const view = render(
		<TextBlockTestHost withToolbar={false}>
			<WidgetContentEditor widget={widget} />
		</TextBlockTestHost>,
	);
	expect(await screen.findByTestId("image")).toBeTruthy();
	fireEvent.mouseOver(screen.getByTestId("image"));
	expect(screen.queryByTestId("component-resizer")).toBeNull();
	const caption = screen.getByDisplayValue("Image caption") as HTMLTextAreaElement;
	expect(caption.readOnly).toBe(true);
	expect(view.container.querySelector('[data-node-view-wrapper][draggable="true"]')).toBeNull();
});

test("leaving edit mode removes image controls and blocks caption updates, entering enables them again", async () => {
	let value = widget;
	const update = jest.fn((props) => {
		value = { ...value, props: { ...value.props, ...props } };
	});
	const edit = { selected: true, error: null, update };
	const host = (editing: boolean) => (
		<TextBlockTestHost withToolbar={false}>
			<WidgetContentEditor edit={editing ? edit : undefined} widget={value} />
		</TextBlockTestHost>
	);
	const view = render(host(true));
	expect(await screen.findByTestId("component-resizer")).toBeTruthy();
	expect((screen.getByDisplayValue("Image caption") as HTMLTextAreaElement).readOnly).toBe(false);
	fireEvent.change(screen.getByDisplayValue("Image caption"), { target: { value: "Edited caption" } });
	await waitFor(() => expect(update).toHaveBeenCalled());
	view.rerender(host(false));
	await waitFor(() => expect(screen.queryByTestId("component-resizer")).toBeNull());
	const caption = screen.getByDisplayValue("Edited caption") as HTMLTextAreaElement;
	expect(caption.readOnly).toBe(true);
	update.mockClear();
	fireEvent.change(caption, { target: { value: "Forbidden caption" } });
	fireEvent.blur(caption);
	expect(update).not.toHaveBeenCalled();
	view.rerender(host(true));
	expect(await screen.findByTestId("component-resizer")).toBeTruthy();
	expect((screen.getByDisplayValue("Edited caption") as HTMLTextAreaElement).readOnly).toBe(false);
});
