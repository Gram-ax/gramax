import { type Property, PropertyTypes } from "@ext/properties/models";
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
	const div = ({ children }: { children?: ReactNode }) => react.createElement("div", null, children);
	return {
		// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
		__esModule: true,
		DropdownMenuEmptyItem: div,
		DropdownMenuItem: div,
		DropdownMenuSub: div,
		DropdownMenuSubContent: div,
		DropdownMenuSubTrigger: div,
	};
});

jest.mock("@ui-kit/Tooltip", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	TextOverflowTooltip: ({ children }: { children?: ReactNode }) =>
		require("react").createElement(require("react").Fragment, null, children),
}));

import PropertyItem from "./PropertyItem";

const numericProperty = { id: "weight", name: "Weight", type: PropertyTypes.numeric } as Property;

const typeByKeys = (input: HTMLInputElement, text: string) => {
	for (const char of text) fireEvent.change(input, { target: { value: input.value + char } });
};

describe("PropertyItem numeric value (gh#935)", () => {
	test.each([
		["0,01", "0.01"],
		["1.5", "1.5"],
	])("keeps %s while it is typed and adds it as %s", (typed, added) => {
		const onClick = jest.fn();
		render(createElement(PropertyItem, { disabled: false, onClick, property: numericProperty }));

		const input = screen.getByPlaceholderText("enter-number") as HTMLInputElement;
		typeByKeys(input, typed);

		expect(input.value).toBe(typed);

		fireEvent.click(screen.getByRole("button", { name: /add/ }));
		expect(onClick).toHaveBeenCalledWith("weight", added);
	});
});
