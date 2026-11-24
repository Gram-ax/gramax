import { fireEvent, render, screen } from "@testing-library/react";
import { createElement, type ReactNode } from "react";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
	hasTranslation: () => false,
}));

jest.mock("@ui-kit/Dropdown", () => {
	const react = require("react");
	return {
		// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
		__esModule: true,
		DropdownMenu: ({ children }: { children?: ReactNode }) => react.createElement("div", null, children),
		DropdownMenuTriggerButton: ({ children }: { children?: ReactNode }) =>
			react.createElement("div", null, children),
		DropdownMenuContent: ({ children }: { children?: ReactNode }) => react.createElement("div", null, children),
		DropdownMenuSearchItem: () => null,
		DropdownMenuSeparator: () => null,
		DropdownMenuCheckboxItem: ({ children, onSelect }: { children?: ReactNode; onSelect?: () => void }) =>
			react.createElement("button", { type: "button", onClick: onSelect }, children),
		useSearchableMenu: () => ({
			search: "",
			setSearch: () => {},
			contentRef: { current: null },
			inputRef: { current: null },
			handleContentKeyDown: () => {},
			handleInputKeyDown: () => {},
			filterItems: <T>(items: T[]) => items,
		}),
	};
});

jest.mock("@ui-kit/Icon", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	Icon: () => null,
}));

jest.mock("@ext/properties/components/PropertyService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		value: {
			properties: new Map([
				["status", { id: "status", name: "Status", type: "Enum", style: "blue" }],
				["due", { id: "due", name: "Due", type: "Date", style: "green" }],
			]),
		},
	},
}));

import { AddGrouping } from "./AddGrouping";

describe("AddGrouping", () => {
	it("offers the default grouping in the same menu as the catalog properties", () => {
		render(createElement(AddGrouping, { groupBy: ["hierarchy"], onChange: () => {} }));

		const items = screen.getAllByRole("button").map((button) => button.textContent);
		expect(items[0]).toBe("catalog.views.group-by-hierarchy");
		expect(items).toContain("Status");
		expect(items).toContain("Due");
	});

	it("replaces the default grouping with the property the author picked", () => {
		const onChange = jest.fn();
		render(createElement(AddGrouping, { groupBy: ["hierarchy"], onChange }));

		fireEvent.click(screen.getByText("Status"));

		expect(onChange).toHaveBeenCalledWith(["status"]);
	});

	it("returns to the default grouping when the last property is unpicked", () => {
		const onChange = jest.fn();
		render(createElement(AddGrouping, { groupBy: ["status"], onChange }));

		fireEvent.click(screen.getByText("Status"));

		expect(onChange).toHaveBeenCalledWith(["hierarchy"]);
	});

	it("offers a property of any type, including a date", () => {
		const onChange = jest.fn();
		render(createElement(AddGrouping, { groupBy: ["status"], onChange }));

		fireEvent.click(screen.getByText("Due"));

		expect(onChange).toHaveBeenCalledWith(["status", "due"]);
	});
});
