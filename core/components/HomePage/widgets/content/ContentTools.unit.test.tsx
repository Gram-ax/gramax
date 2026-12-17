import { webcrypto } from "node:crypto";
import FetchService from "@core-ui/ApiServices/FetchService";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import t from "@ext/localization/locale/translate";
import createImages from "@ext/markdown/elements/image/edit/logic/createImages";
import type { ContentWidgetLayoutItem } from "@ext/workspace/WorkspaceConfig";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import WidgetToolbar from "../toolbar/WidgetToolbar";
import { CONTENT_FILE_NAME } from "./contentFile";
import { TextBlockTestHost } from "./TextBlockTestHost";
import WidgetContentEditor from "./WidgetContentEditor";

beforeAll(() => Object.defineProperty(global.crypto, "subtle", { value: webcrypto.subtle, configurable: true }));

const id = "12345678-1234-1234-1234-123456789abc";
afterEach(() => jest.restoreAllMocks());
jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { fetch: jest.fn() },
}));

jest.mock("@ext/markdown/elements/image/edit/logic/createImages", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker.
	__esModule: true,
	default: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("@ext/markdown/elements/article/edit/helpers/InlineToolbar", () => ({ InlineToolbar: () => null }));
jest.mock("@ext/markdown/elements/link/edit/logic/LinkHoverTooltipManager", () => ({
	LinkHoverTooltipManager: jest.fn(),
}));

test("opens the article tools on the home page and uploads pictures only through that menu", async () => {
	jest.mocked(FetchService.fetch).mockResolvedValue({
		ok: true,
		text: async () => `./${id}/notes.txt`,
	} as Awaited<ReturnType<typeof FetchService.fetch>>);
	const widget: ContentWidgetLayoutItem = {
		type: "widget",
		widget: "content",
		id,
		w: 2,
		h: 4,
		props: { document: { type: "doc", content: [{ type: "paragraph" }] } },
	};
	const anchorRef = createRef<HTMLDivElement>();
	const update = jest.fn();
	render(
		<TextBlockTestHost withToolbar={false}>
			<div ref={anchorRef}>
				<WidgetContentEditor edit={{ selected: true, error: null, update }} widget={widget} />
			</div>
			<WidgetToolbar anchorRef={anchorRef} update={jest.fn()} widget={widget} />
		</TextBlockTestHost>,
	);
	const tools = screen.getByTestId("tb-semi-blocks");
	await waitFor(() => expect(tools.hasAttribute("disabled")).toBe(false));
	expect(screen.queryByRole("button", { name: "Image" })).toBeNull();
	fireEvent.keyDown(tools, { key: "Enter", code: "Enter" });
	const menu = await screen.findByRole("menu");
	expect(screen.getByText("Image")).toBeTruthy();
	const file = new File(["png"], "picture.png", { type: "image/png" });
	fireEvent.change(menu.querySelector('input[type="file"][accept="image/*"]'), { target: { files: [file] } });
	await waitFor(() =>
		expect(createImages).toHaveBeenCalledWith(
			[file],
			expect.anything(),
			CONTENT_FILE_NAME,
			expect.objectContaining({ isEmbedded: true }),
		),
	);
	await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
	fireEvent.keyDown(tools, { key: "Enter", code: "Enter" });
	const filesMenu = await screen.findByRole("menu");
	const attachment = new File(["attachment bytes"], "notes.txt", { type: "text/plain" });
	Object.defineProperty(attachment, "arrayBuffer", {
		value: async () => new TextEncoder().encode("attachment bytes").buffer,
	});
	fireEvent.change(filesMenu.querySelector('input[type="file"]:not([accept])'), { target: { files: [attachment] } });
	await waitFor(() => expect(document.querySelector("gr-file")?.textContent).toBe("notes.txt"));
	const src = document.querySelector("gr-file").getAttribute("resourcepath");
	expect(src).toBe(`./${id}/notes.txt`);
	expect(FetchService.fetch).toHaveBeenCalledWith(expect.anything(), {
		data: Buffer.from("attachment bytes"),
	});
	expect(update.mock.calls.some(([props]) => JSON.stringify(props.document).includes(src))).toBe(true);
	expect(update.mock.calls.every(([props]) => props.resources === undefined)).toBe(true);
});

test.each([
	{ mode: "classic GES", enterprise: { gesUrl: "https://ges.example" }, enterpriseCloud: undefined, allowed: false },
	{ mode: "local", enterprise: undefined, enterpriseCloud: undefined, allowed: true },
	{
		mode: "classic GES with LFS",
		enterprise: { gesUrl: "https://ges.example", widgetResourcesEnabled: true },
		enterpriseCloud: undefined,
		allowed: true,
	},
	{
		mode: "GES Cloud",
		enterprise: { gesUrl: "https://ges.example" },
		enterpriseCloud: { url: "https://cloud.example" },
		allowed: true,
	},
])("shows the appropriate text widget tools in $mode", async ({ enterprise, enterpriseCloud, allowed }) => {
	jest.spyOn(WorkspaceService, "current").mockReturnValue({
		path: "workspace",
		name: "Test",
		enterprise,
		enterpriseCloud,
	});
	const widget: ContentWidgetLayoutItem = {
		type: "widget",
		widget: "content",
		id,
		w: 2,
		h: 4,
		props: { document: { type: "doc", content: [{ type: "paragraph" }] } },
	};
	const anchorRef = createRef<HTMLDivElement>();
	render(
		<TextBlockTestHost withToolbar={false}>
			<div ref={anchorRef}>
				<WidgetContentEditor edit={{ selected: true, error: null, update: jest.fn() }} widget={widget} />
			</div>
			<WidgetToolbar anchorRef={anchorRef} update={jest.fn()} widget={widget} />
		</TextBlockTestHost>,
	);
	const tools = screen.getByTestId("tb-semi-blocks");
	await waitFor(() => expect(tools.hasAttribute("disabled")).toBe(false));
	fireEvent.keyDown(tools, { key: "Enter", code: "Enter" });
	const menu = await screen.findByRole("menu");
	const menuText = menu.textContent;
	fireEvent.keyDown(menu, { key: "Escape", code: "Escape" });
	await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("textbox")));
	expect(menuText).toContain("HTML");
	expect(menuText).toContain(t("editor.tabs.name"));
	for (const label of [
		t("editor.attachments"),
		t("diagrams"),
		t("file"),
		t("image"),
		t("editor.video.name"),
		t("icon-picker.trigger"),
		t("diagram.names.mermaid"),
	]) {
		expect({ label, visible: menuText.includes(label) }).toEqual({ label, visible: allowed });
	}
});
