import { type Property, PropertyTypes } from "@ext/properties/models";
import PropertyColor from "@ext/properties/models/PropertyColor";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { createElement } from "react";
import { DatePropertyValue } from "./DatePropertyValue";
import { EnumPropertyValue } from "./EnumPropertyValue";
import { FlagPropertyValue } from "./FlagPropertyValue";
import { ManyPropertyValue } from "./ManyPropertyValue";
import { NumericPropertyValue } from "./NumericPropertyValue";
import { TextPropertyValue } from "./TextPropertyValue";

const property = (type: PropertyTypes, value?: string[], values = ["Alpha", "Beta"]): Property => ({
	id: type,
	name: type,
	type,
	style: PropertyColor.blue,
	values,
	value,
});

const manyValues = ["Alpha", "Beta", "Gamma", "Delta", "Epsilon", "Zeta", "Eta", "Theta", "Iota"];

const openChoiceMenu = (values: string[]) => {
	const props = handlers();
	render(
		createElement(
			TooltipProvider,
			null,
			createElement(EnumPropertyValue, {
				disabled: false,
				isAssigned: false,
				property: property(PropertyTypes.enum, undefined, values),
				...props,
			}),
		),
	);

	fireEvent.keyDown(screen.getByRole("button", { name: PropertyTypes.enum }), { key: "Enter" });
};

const handlers = () => ({ onDelete: jest.fn(), onSubmit: jest.fn() });

describe("article property value components", () => {
	it("renders existing enum and many values with the current property tags", () => {
		const enumHandlers = handlers();
		const manyHandlers = handlers();

		render(
			createElement(
				TooltipProvider,
				null,
				createElement(EnumPropertyValue, {
					disabled: false,
					isAssigned: true,
					property: property(PropertyTypes.enum, ["Alpha"]),
					...enumHandlers,
				}),
				createElement(ManyPropertyValue, {
					disabled: false,
					isAssigned: true,
					property: property(PropertyTypes.many, ["Alpha", "Beta"]),
					...manyHandlers,
				}),
			),
		);

		expect(screen.getAllByTestId("property-tag")).toHaveLength(3);
		expect(screen.getAllByText("Alpha")).toHaveLength(2);
		expect(screen.getByText("Beta")).toBeTruthy();
	});

	it("keeps rendered value tags out of pointer hit testing", () => {
		const props = handlers();
		render(
			createElement(
				TooltipProvider,
				null,
				createElement(EnumPropertyValue, {
					disabled: false,
					isAssigned: true,
					property: property(PropertyTypes.enum, ["Alpha"]),
					...props,
				}),
			),
		);

		expect(screen.getByTestId("property-tag").closest(".pointer-events-none")).not.toBeNull();
	});

	it("toggles a flag directly from its checkbox", () => {
		const props = handlers();
		render(
			createElement(FlagPropertyValue, {
				disabled: false,
				isAssigned: true,
				property: property(PropertyTypes.flag),
				...props,
			}),
		);

		const checkbox = screen.getByRole("checkbox");
		expect(checkbox.getAttribute("data-state")).toBe("checked");
		fireEvent.click(checkbox);

		expect(props.onSubmit).toHaveBeenCalledWith(PropertyTypes.flag);
	});

	it("renders an empty date as a dedicated calendar trigger", () => {
		const props = handlers();
		render(
			createElement(DatePropertyValue, {
				disabled: false,
				isAssigned: false,
				property: property(PropertyTypes.date),
				...props,
			}),
		);

		expect(screen.getByRole("button", { name: PropertyTypes.date })).toBeTruthy();
		expect(screen.getByText("(empty)")).toBeTruthy();
	});

	it("clears an assigned date from the calendar popover", () => {
		const props = handlers();
		render(
			createElement(
				TooltipProvider,
				null,
				createElement(DatePropertyValue, {
					disabled: false,
					isAssigned: true,
					property: property(PropertyTypes.date, ["2026-09-15T00:00:00.000Z"]),
					...props,
				}),
			),
		);

		fireEvent.click(screen.getByRole("button", { name: PropertyTypes.date }));
		fireEvent.click(screen.getByRole("button", { name: "Clear" }));

		expect(props.onDelete).toHaveBeenCalledWith(PropertyTypes.date);
	});

	it.each([
		["text", TextPropertyValue, PropertyTypes.text, "text"],
		["numeric", NumericPropertyValue, PropertyTypes.numeric, "decimal"],
	])("commits the dedicated %s editor on blur", (_label, Component, type, inputMode) => {
		const props = handlers();
		render(
			createElement(
				TooltipProvider,
				null,
				createElement(Component, {
					disabled: false,
					isAssigned: true,
					property: property(type, ["12"]),
					...props,
				}),
			),
		);

		const input = screen.getByRole("textbox");
		expect(input.getAttribute("inputmode")).toBe(inputMode === "text" ? null : inputMode);
		fireEvent.change(input, { target: { value: "24" } });
		fireEvent.blur(input);

		expect(props.onSubmit).toHaveBeenCalledWith(type, "24");
	});

	it.each([
		["0,01", "0.01"],
		["1.5", "1.5"],
	])("fills an empty numeric property with %s as %s (gh#935)", (typed, submitted) => {
		const props = handlers();
		render(
			createElement(
				TooltipProvider,
				null,
				createElement(NumericPropertyValue, {
					disabled: false,
					isAssigned: false,
					property: property(PropertyTypes.numeric),
					...props,
				}),
			),
		);

		const input = screen.getByLabelText(PropertyTypes.numeric);
		fireEvent.change(input, { target: { value: typed } });
		fireEvent.blur(input);

		expect(props.onSubmit).toHaveBeenCalledWith(PropertyTypes.numeric, submitted);
	});

	it("leaves a stored number untouched when the field is left unchanged", () => {
		const props = handlers();
		render(
			createElement(
				TooltipProvider,
				null,
				createElement(NumericPropertyValue, {
					disabled: false,
					isAssigned: true,
					property: property(PropertyTypes.numeric, ["1.50"]),
					...props,
				}),
			),
		);

		fireEvent.blur(screen.getByLabelText(PropertyTypes.numeric));

		expect(props.onSubmit).not.toHaveBeenCalled();
	});

	it("offers a search field only once a choice property has many values", () => {
		openChoiceMenu(manyValues);

		expect(screen.getByRole("searchbox")).toBeTruthy();
	});

	it("keeps a short choice list free of the search field", () => {
		openChoiceMenu(["Alpha", "Beta"]);

		expect(screen.queryByRole("searchbox")).toBeNull();
	});

	it("filters the choice list down to the searched values", () => {
		openChoiceMenu(manyValues);

		fireEvent.change(screen.getByRole("searchbox"), { target: { value: "et" } });

		expect(screen.getAllByRole("menuitemradio").map((item) => item.textContent)).toEqual([
			"Beta",
			"Zeta",
			"Eta",
			"Theta",
		]);
	});

	it("reports an empty result instead of the empty-value hint while searching", () => {
		openChoiceMenu(manyValues);

		fireEvent.change(screen.getByRole("searchbox"), { target: { value: "omega" } });

		expect(screen.getByText("No values")).toBeTruthy();
	});
});
