import { render, screen } from "@testing-library/react";
import type { Editor } from "@tiptap/react";
import { CommentFooter } from "./CommentFooter";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ext/markdown/elements/comment/edit/components/Popover/CommentInput", () => ({ countCharacters: () => 0 }));
const mockIconButton = jest.fn();
jest.mock("@ui-kit/Button", () => ({
	Button: ({ children }: { children: React.ReactNode }) => <button type="button">{children}</button>,
	IconButton: (props: { icon: string; "aria-label"?: string }) => {
		mockIconButton(props);
		return <button aria-label={props["aria-label"] ?? props.icon} type="button" />;
	},
}));
jest.mock("@ui-kit/Tooltip", () => ({
	Tooltip: ({ children }: { children: React.ReactNode }) => <span data-testid="tooltip">{children}</span>,
	TooltipTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
	TooltipContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
	TooltipShortcut: ({ value }: { value: string }) => <kbd>{value}</kbd>,
}));

const editor = {
	isDestroyed: false,
	isEmpty: false,
	state: { doc: {} },
	on: jest.fn(),
	off: jest.fn(),
	getJSON: () => ({ content: [] }),
} as unknown as Editor;

describe("CommentFooter of a new message", () => {
	test("names the Esc shortcut of the cancel and keeps the kit's own size of its button", () => {
		render(<CommentFooter editable editor={editor} onCancel={jest.fn()} onConfirm={jest.fn()} />);

		const cancel = screen.getByLabelText("cancel");
		expect(cancel.closest("[data-testid=tooltip]")?.textContent).toContain("Esc");
		const props = mockIconButton.mock.calls.map(([call]) => call).find((call) => call.icon === "x");
		expect(props).toMatchObject({ size: "xs", variant: "text" });
		expect(props).not.toHaveProperty("className");
		expect(props).not.toHaveProperty("iconClassName");
	});

	test("names the Mod-Enter shortcut of the send, as the save of an edited message names it", () => {
		render(<CommentFooter editable editor={editor} onCancel={jest.fn()} onConfirm={jest.fn()} />);

		expect(screen.getByLabelText("send").closest("[data-testid=tooltip]")?.textContent).toContain("Mod-Enter");
	});
});
