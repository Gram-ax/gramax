import t from "@ext/localization/locale/translate";
import { type Property, PropertyTypes } from "@ext/properties/models";
import PropertyColor from "@ext/properties/models/PropertyColor";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { ArticlePropertiesPopoverContent } from "./ArticlePropertiesPopoverContent";

const mockOpenPropertyEditor = jest.fn();
const mockDndContext = jest.fn(({ children }: { children: ReactNode }) => children);

jest.mock("@ext/properties/logic/hooks/usePropertyEditor", () => ({
	usePropertyEditor: () => mockOpenPropertyEditor,
}));

jest.mock("@ext/properties/logic/hooks/useReorderCatalogProperties", () => ({
	useReorderCatalogProperties: () => ({ isSaving: false, reorder: jest.fn() }),
}));

jest.mock("./ArticlePropertyRow", () => ({
	ArticlePropertyRow: ({ property }: { property: Property }) => <div>{property.name}</div>,
}));

jest.mock("@dnd-kit/core", () => ({
	closestCenter: jest.fn(),
	DndContext: (props: { children: ReactNode }) => {
		mockDndContext(props);
		return props.children;
	},
	KeyboardSensor: jest.fn(),
	PointerSensor: jest.fn(),
	useSensor: jest.fn(),
	useSensors: jest.fn(() => []),
}));

jest.mock("@dnd-kit/sortable", () => ({
	SortableContext: ({ children }: { children: ReactNode }) => children,
	sortableKeyboardCoordinates: jest.fn(),
	verticalListSortingStrategy: jest.fn(),
}));

const property = (id: string, name: string): Property => ({
	id,
	name,
	style: PropertyColor.blue,
	type: PropertyTypes.text,
});

describe("ArticlePropertiesPopoverContent", () => {
	beforeEach(() => {
		mockDndContext.mockClear();
		mockOpenPropertyEditor.mockClear();
	});

	it("renders all catalog properties in catalog order, including empty values", () => {
		const first = property("first", "First");
		const second = property("second", "Second");

		render(
			<ArticlePropertiesPopoverContent
				catalogProperties={
					new Map([
						[first.id, first],
						[second.id, second],
					])
				}
				onDelete={jest.fn()}
				onSubmit={jest.fn()}
				properties={[{ ...second, value: ["assigned"] }]}
			/>,
		);

		expect(screen.getByRole("heading", { name: t("properties.article-title") })).toBeTruthy();
		expect(screen.getByTestId("article-properties-scroll")).toBeTruthy();
		expect(screen.getByText("First")).toBeTruthy();
		expect(screen.getByText("Second")).toBeTruthy();
	});

	it("keeps text properties with markdown-like values and leaves out block markdown properties", () => {
		const list = { ...property("list", "List-like"), value: ["- черновик"] };
		const heading = { ...property("heading", "Heading-like"), value: ["# 1"] };
		const block = { ...property("block", "Block"), type: PropertyTypes.blockMd, value: ["- пункт"] };

		render(
			<ArticlePropertiesPopoverContent
				catalogProperties={new Map([list, heading, block].map((item) => [item.id, item]))}
				onDelete={jest.fn()}
				onSubmit={jest.fn()}
				properties={[list, heading, block]}
			/>,
		);

		expect(screen.getByText("List-like")).toBeTruthy();
		expect(screen.getByText("Heading-like")).toBeTruthy();
		expect(screen.queryByText("Block")).toBeNull();
	});

	it("opens a new property editor from the footer menu item", () => {
		render(
			<ArticlePropertiesPopoverContent
				catalogProperties={new Map()}
				onDelete={jest.fn()}
				onSubmit={jest.fn()}
				properties={[]}
			/>,
		);

		expect(screen.getByText("No properties yet")).toBeTruthy();
		expect(screen.getByText(/Add properties to easily\s+filter and find articles/)).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: t("properties.add") }));
		expect(mockOpenPropertyEditor).toHaveBeenCalledWith(null);
	});
});
