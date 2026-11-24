import { renderHook } from "@testing-library/react";

const itemLinks: unknown[] = [];

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { value: { conf: { isReadOnly: false } } },
}));
jest.mock("@core-ui/stores/ItemLinksStore/ItemLinksStore.provider", () => ({
	useItemLinks: () => itemLinks,
}));
jest.mock("@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider", () => ({
	useArticlePropsStore: (selector: (state: unknown) => unknown) => selector({ data: { ref: { path: "a.md" } } }),
}));
jest.mock("@ext/properties/components/PropertyService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { value: { articleProperties: [], setArticleProperties: () => {}, properties: new Map() } },
}));
jest.mock("@ext/properties/logic/hooks/useUpdateArticleProperty", () => ({
	useUpdateArticleProperty: () => ({ onSubmit: () => {}, onDelete: () => {} }),
}));
jest.mock("@ext/properties/logic/hooks/usePropertyEditor", () => ({
	usePropertyEditor: () => () => {},
}));

import { useArticlePropertiesSectionData } from "./ArticlePropertiesSection";

describe("useArticlePropertiesSectionData", () => {
	it("keeps properties editable for an article the applied view filtered out of the tree", () => {
		const { result } = renderHook(() => useArticlePropertiesSectionData());

		expect(result.current.isReadOnly).toBe(false);
	});
});
