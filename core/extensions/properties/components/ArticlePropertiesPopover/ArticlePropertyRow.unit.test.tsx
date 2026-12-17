import { PropertyTypes } from "@ext/properties/models";
import PropertyColor from "@ext/properties/models/PropertyColor";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { createElement } from "react";
import { ArticlePropertyRow } from "./ArticlePropertyRow";

jest.mock("@dnd-kit/sortable", () => ({
	useSortable: () => ({
		attributes: {},
		isDragging: false,
		listeners: {},
		setActivatorNodeRef: jest.fn(),
		setNodeRef: jest.fn(),
		transform: null,
		transition: undefined,
	}),
}));

jest.mock("./PropertyValue/PropertyValue", () => ({ PropertyValue: () => null }));

const property = {
	id: "owner",
	name: "Owner",
	type: PropertyTypes.many,
	style: PropertyColor.green,
};

describe("ArticlePropertyRow", () => {
	it("opens the property editor from a dedicated button and exposes a separate drag handle", () => {
		const onEdit = jest.fn();
		render(
			createElement(
				TooltipProvider,
				null,
				createElement(ArticlePropertyRow, {
					disabled: false,
					isAssigned: false,
					onDelete: jest.fn(),
					onEdit,
					onSubmit: jest.fn(),
					property,
				}),
			),
		);

		const editButton = screen.getByRole("button", { name: "Edit property" });
		expect(editButton.querySelector(".lucide-settings")).toBeTruthy();

		fireEvent.click(editButton);

		expect(onEdit).toHaveBeenCalledWith("owner");
		expect(screen.getByRole("button", { name: "Move property" })).toBeTruthy();
	});

	it("renders the drag handle inside the property name so it replaces the icon without losing hover", () => {
		render(
			createElement(
				TooltipProvider,
				null,
				createElement(ArticlePropertyRow, {
					disabled: false,
					isAssigned: false,
					onDelete: jest.fn(),
					onEdit: jest.fn(),
					onSubmit: jest.fn(),
					property,
				}),
			),
		);

		const propertyName = screen.getByRole("button", { name: "Owner" });
		const dragHandle = screen.getByRole("button", { name: "Move property" });

		expect(propertyName.contains(dragHandle)).toBe(true);
	});

	it("does not expose catalog editing controls while disabled", () => {
		const onEdit = jest.fn();
		render(
			createElement(
				TooltipProvider,
				null,
				createElement(ArticlePropertyRow, {
					disabled: true,
					isAssigned: false,
					onDelete: jest.fn(),
					onEdit,
					onSubmit: jest.fn(),
					property,
				}),
			),
		);

		expect(screen.queryByRole("button", { name: "Move property" })).toBeNull();
		expect(screen.queryByRole("button", { name: "Edit property" })).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Owner" }));
		expect(onEdit).not.toHaveBeenCalled();
	});
});
