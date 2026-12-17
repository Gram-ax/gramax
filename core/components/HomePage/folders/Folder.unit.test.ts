import { act, fireEvent, render, screen } from "@testing-library/react";
import { type ComponentProps, createElement, type ReactNode } from "react";
import Folder from "./Folder";

let latestOnOpenChange: ((open: boolean) => void) | undefined;

jest.mock("@ext/localization/locale/translate", () => (key: string) => key);
jest.mock("@ui-kit/Card", () => ({
	ActionCard: ({ children }: { children: ReactNode }) =>
		require("react").createElement("div", { "data-testid": "action-card" }, children),
	CardFolder: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
	CardMenuTrigger: (props: ComponentProps<"button">) => require("react").createElement("button", props),
	CardSubTitle: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
	CardTitle: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
}));
jest.mock("@ui-kit/ConfirmPopover", () => ({
	ConfirmMenuItem: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
}));
jest.mock("@ui-kit/Dropdown", () => ({
	DropdownMenu: ({ children, onOpenChange }: { children: ReactNode; onOpenChange?: (open: boolean) => void }) => {
		latestOnOpenChange = onOpenChange;
		return children;
	},
	DropdownMenuContent: ({ children }: { children: ReactNode }) => children,
	DropdownMenuItem: ({ children }: { children: ReactNode }) => children,
	DropdownMenuTrigger: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("./FolderCatalogThumbs", () => ({ FolderCatalogThumbs: () => null }));

describe("Folder rename", () => {
	test("does not save a renamed folder after Escape", () => {
		const onTitleChange = jest.fn();
		render(
			createElement(Folder, {
				folder: { type: "folder", id: "docs", title: "Before", items: [] },
				isRenaming: true,
				linkByName: {},
				onTitleChange,
			}),
		);

		const input = screen.getByLabelText("folder-title");
		fireEvent.focus(input);
		fireEvent.change(input, { target: { value: "After" } });
		fireEvent.keyDown(input, { key: "Escape" });
		fireEvent.blur(input);

		expect(onTitleChange).not.toHaveBeenCalled();
	});

	test("does not save an empty title and keeps the previous one", () => {
		const onTitleChange = jest.fn();
		render(
			createElement(Folder, {
				folder: { type: "folder", id: "docs", title: "Before", items: [] },
				isRenaming: true,
				linkByName: {},
				onTitleChange,
			}),
		);

		const input = screen.getByLabelText("folder-title");
		fireEvent.focus(input);
		fireEvent.change(input, { target: { value: "   " } });
		fireEvent.blur(input);

		expect(onTitleChange).not.toHaveBeenCalled();
	});

	test("collapses repeated whitespace in a saved title", () => {
		const onTitleChange = jest.fn();
		render(
			createElement(Folder, {
				folder: { type: "folder", id: "docs", title: "Before", items: [] },
				isRenaming: true,
				linkByName: {},
				onTitleChange,
			}),
		);

		const input = screen.getByLabelText("folder-title");
		fireEvent.focus(input);
		fireEvent.change(input, { target: { value: "  New   folder  " } });
		fireEvent.blur(input);

		expect(onTitleChange).toHaveBeenCalledWith("New folder");
	});
});

describe("Folder menu overlay", () => {
	const menuActions = [{ key: "rename", label: "Rename", onClick: jest.fn() }];

	beforeEach(() => {
		latestOnOpenChange = undefined;
	});

	test("wraps CardMenuTrigger in a masked bg-inherit overlay that opens via menu state without :has()", () => {
		render(
			createElement(Folder, {
				folder: { type: "folder", id: "docs", title: "Very long folder title", items: [] },
				linkByName: {},
				menuActions,
			}),
		);

		const card = screen.getByTestId("action-card");
		const trigger = screen.getByRole("button", { name: "more-actions" });
		const overlay = trigger.parentElement;

		expect(overlay).not.toBeNull();
		expect(overlay).not.toBe(card);
		expect(trigger.className.split(/\s+/)).toEqual(expect.arrayContaining(["static", "pointer-events-auto"]));
		expect(overlay?.className).toContain("bg-inherit");
		expect(overlay?.className).toContain("pl-6");
		expect(overlay?.className).toContain("[mask-image:linear-gradient(to_right,transparent,black_1.5rem)]");
		expect(overlay?.className).toContain("pointer-events-none");
		expect(overlay?.className).toContain("opacity-0");
		expect(overlay?.className).toContain("group-hover/card:opacity-100");
		expect(overlay?.className).toContain("group-focus-within/card:opacity-100");
		expect(overlay?.className).toContain("touch:opacity-100");
		expect(overlay?.className).not.toContain("has-[");

		expect(latestOnOpenChange).toBeDefined();
		act(() => latestOnOpenChange?.(true));
		expect(overlay?.className).toContain("opacity-100");
		expect(overlay?.className.split(/\s+/)).not.toContain("opacity-0");

		act(() => latestOnOpenChange?.(false));
		expect(overlay?.className.split(/\s+/)).toContain("opacity-0");
	});

	test("hides the menu overlay while renaming", () => {
		render(
			createElement(Folder, {
				folder: { type: "folder", id: "docs", title: "Before", items: [] },
				isRenaming: true,
				linkByName: {},
				menuActions,
			}),
		);

		expect(screen.queryByRole("button", { name: "more-actions" })).toBeNull();
	});
});
