import { fireEvent, render, screen } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import GroupHeader from "./GroupHeader";

jest.mock("@ext/localization/locale/translate", () => (key: string) => key);
jest.mock("@ui-kit/Button", () => ({ IconButton: () => null }));
jest.mock("@ui-kit/Dropdown", () => ({
	DropdownMenu: ({ children }: { children: ReactNode }) => children,
	DropdownMenuContent: ({ children }: { children: ReactNode }) => children,
	DropdownMenuItem: ({ children }: { children: ReactNode }) => children,
	DropdownMenuTrigger: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@ui-kit/ConfirmPopover", () => ({ ConfirmMenuItem: ({ children }: { children: ReactNode }) => children }));
jest.mock("../confirmations", () => ({
	convertSectionToFolderConfirmation: () => ({ title: "convert" }),
	homepageDeleteConfirmation: () => ({ title: "delete" }),
}));
jest.mock("@ui-kit/Tooltip", () => ({
	Tooltip: ({ children }: { children: ReactNode }) => children,
	TooltipContent: ({ children }: { children: ReactNode }) => children,
	TooltipTrigger: ({ children }: { children: ReactNode }) => children,
}));

const editableHeader = (title: string, onTitleChange: jest.Mock) =>
	createElement(GroupHeader, {
		editActions: {
			onTitleChange,
			onConvertToFolder: () => {},
			convertToFolderDisabled: false,
			convertToFolderNeedsConfirm: false,
			onDelete: () => {},
		},
		title,
	});

const titleInput = () => screen.getByLabelText<HTMLInputElement>("section-title");

describe("GroupHeader rename", () => {
	test("renders the title as plain text outside edit mode", () => {
		render(createElement(GroupHeader, { title: "Before" }));

		expect(screen.queryByLabelText("section-title")).toBeNull();
		expect(screen.getByText("Before")).toBeTruthy();
	});

	test("renders the title in an input in edit mode", () => {
		render(editableHeader("Before", jest.fn()));

		expect(titleInput().value).toBe("Before");
	});

	test("saves the edited title on blur", () => {
		const onTitleChange = jest.fn();
		render(editableHeader("Before", onTitleChange));

		fireEvent.change(titleInput(), { target: { value: "After" } });
		fireEvent.blur(titleInput());

		expect(onTitleChange).toHaveBeenCalledWith("After");
	});

	test("does not save a renamed section after Escape and restores the title", () => {
		const onTitleChange = jest.fn();
		render(editableHeader("Before", onTitleChange));

		fireEvent.change(titleInput(), { target: { value: "After" } });
		fireEvent.keyDown(titleInput(), { key: "Escape" });
		fireEvent.blur(titleInput());

		expect(onTitleChange).not.toHaveBeenCalled();
		expect(titleInput().value).toBe("Before");
	});

	test("does not save an empty title and keeps the previous one", () => {
		const onTitleChange = jest.fn();
		render(editableHeader("Before", onTitleChange));

		fireEvent.change(titleInput(), { target: { value: "   " } });
		fireEvent.blur(titleInput());

		expect(onTitleChange).not.toHaveBeenCalled();
		expect(titleInput().value).toBe("Before");
	});

	test("collapses repeated whitespace in a saved title", () => {
		const onTitleChange = jest.fn();
		render(editableHeader("Before", onTitleChange));

		fireEvent.change(titleInput(), { target: { value: "  New   section  " } });
		fireEvent.blur(titleInput());

		expect(onTitleChange).toHaveBeenCalledWith("New section");
	});

	test("shows a title changed elsewhere, such as by undo", () => {
		const { rerender } = render(editableHeader("Before", jest.fn()));

		rerender(editableHeader("Restored", jest.fn()));

		expect(titleInput().value).toBe("Restored");
	});
});
