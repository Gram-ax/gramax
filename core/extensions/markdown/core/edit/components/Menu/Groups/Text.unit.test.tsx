/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import sendBug from "@ext/bugsnag/logic/sendBug";
import type { ExtensionButtonProps } from "@gramax/sdk/editor";
import { render, screen } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import type { ReactElement, ReactNode } from "react";
import TextMenuGroup from "./Text";

const pluginComponents: ((props: ExtensionButtonProps) => ReactElement)[] = [];

jest.mock("@plugins/store", () => ({ getPluginComponents: () => pluginComponents }));
jest.mock("@ext/bugsnag/logic/sendBug", () => ({ __esModule: true, default: jest.fn() }));
const mockRecordException = jest.fn();
jest.mock("@ext/loggers/opentelemetry", () => ({ span: () => ({ recordException: mockRecordException }) }));
jest.mock("@ext/markdown/elements/em/edit/components/EmMenuButton", () => () => null);
jest.mock("@ext/markdown/elements/highlight/edit/components/HighlightMenuButton", () => () => null);
jest.mock("@ext/markdown/elements/strikethrough/edit/components/StrikeMenuButton", () => () => null);
jest.mock("@ext/markdown/elements/strong/edit/components/StrongMenuButton", () => () => null);
jest.mock("@ui-kit/GlassToolbar", () => ({
	GlassToolbarGroup: ({ children }: { children: ReactNode }) => <div>{children}</div>,
	GlassToolbarSeparator: () => null,
}));

const editor = {} as Editor;

const PluginButton = (_: ExtensionButtonProps) => <button type="button">plugin</button>;

// What a hook-using plugin component hits when it bundles its own React: its dispatcher is null.
const ForeignReactHookButton = (): ReactElement => {
	throw new TypeError("Cannot read properties of null (reading 'useState')");
};

describe("TextMenuGroup plugin buttons", () => {
	beforeEach(() => {
		pluginComponents.length = 0;
		jest.clearAllMocks();
		jest.spyOn(console, "error").mockImplementation(() => undefined);
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	test("keeps the toolbar and the other plugin buttons when one plugin button throws", () => {
		pluginComponents.push(ForeignReactHookButton, PluginButton);

		render(<TextMenuGroup editor={editor} isSelectionMenu />);

		expect(screen.getByText("plugin")).toBeTruthy();
	});

	test("records the plugin's error instead of reporting it to Bugsnag", () => {
		pluginComponents.push(ForeignReactHookButton);

		render(<TextMenuGroup editor={editor} />);

		expect(mockRecordException).toHaveBeenCalledWith(
			expect.objectContaining({ message: expect.stringContaining("useState") }),
		);
		expect(sendBug).not.toHaveBeenCalled();
	});

	test("keeps a caught error with the button that threw, not with its place in the toolbar", () => {
		pluginComponents.push(ForeignReactHookButton, PluginButton);
		const { rerender } = render(<TextMenuGroup editor={editor} />);

		pluginComponents.splice(0, 1);
		rerender(<TextMenuGroup editor={editor} />);

		expect(screen.getByText("plugin")).toBeTruthy();
	});
});
