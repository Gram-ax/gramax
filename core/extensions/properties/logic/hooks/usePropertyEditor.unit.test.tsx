import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import { type Property, PropertyTypes } from "@ext/properties/models";
import PropertyColor from "@ext/properties/models/PropertyColor";
import { act, renderHook } from "@testing-library/react";
import { usePropertyEditor } from "./usePropertyEditor";

const mockSaveCatalogProperty = jest.fn();

jest.mock("@core-ui/ContextServices/ArticleProps", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { value: { logicPath: "article.md" } },
}));

jest.mock("@ext/properties/logic/hooks/useUpdateCatalogProperty", () => ({
	useUpdateCatalogProperty: () => mockSaveCatalogProperty,
}));

const property: Property = {
	id: "owner",
	name: "Owner",
	style: PropertyColor.blue,
	type: PropertyTypes.many,
};

describe("usePropertyEditor", () => {
	beforeEach(() => {
		jest.spyOn(ModalToOpenService, "setValue").mockImplementation();
		jest.spyOn(ModalToOpenService, "resetValue").mockImplementation();
		mockSaveCatalogProperty.mockReset();
	});

	afterEach(() => jest.restoreAllMocks());

	it("opens an existing property by id and a new property without data", () => {
		const { result } = renderHook(() =>
			usePropertyEditor({
				canAdd: true,
				catalogProperties: new Map([[property.id, property]]),
				properties: [],
			}),
		);

		act(() => result.current(property.id));
		expect(ModalToOpenService.setValue).toHaveBeenLastCalledWith(
			expect.anything(),
			expect.objectContaining({ data: property }),
		);

		act(() => result.current(null));
		expect(ModalToOpenService.setValue).toHaveBeenLastCalledWith(
			expect.anything(),
			expect.objectContaining({ data: undefined }),
		);
	});
});
