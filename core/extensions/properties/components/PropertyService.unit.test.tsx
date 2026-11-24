import { type Property, PropertyTypes, type PropertyValue } from "@ext/properties/models";
import PropertyColor from "@ext/properties/models/PropertyColor";
import { act, render, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import PropertyServiceProvider, { type PropertyService } from "./PropertyService";

let mockCatalogProperties: Property[] = [];
let mockArticleProperties: PropertyValue[] = [];
let mockArticlePath = "article-a.md";
let mockTemplateProperties: Property[] = [];

jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: unknown) => unknown) =>
		selector({ data: { properties: mockCatalogProperties } }),
}));

jest.mock("@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider", () => ({
	useArticlePropsStore: (selector: (state: unknown) => unknown) =>
		selector({
			data: {
				properties: mockArticleProperties,
				templateProperties: mockTemplateProperties,
				ref: { path: mockArticlePath },
			},
		}),
}));

const property = (id: string): Property => ({
	id,
	name: id,
	style: PropertyColor.blue,
	type: PropertyTypes.text,
});

describe("PropertyServiceProvider", () => {
	afterEach(() => {
		mockTemplateProperties = [];
	});

	it("uses template definitions for its property ids and drops them when another article is opened", async () => {
		const local = { ...property("same-id"), name: "Local definition" };
		const shared = { ...property("same-id"), name: "Shared definition" };
		mockCatalogProperties = [local];
		mockTemplateProperties = [shared];
		mockArticleProperties = [{ id: shared.id, value: ["filled"] }];
		mockArticlePath = "from-template.md";
		let service: PropertyService | undefined;
		const Consumer = () => {
			service = PropertyServiceProvider.value;
			return null;
		};
		const tree = () => (
			<PropertyServiceProvider.Provider>
				<Consumer />
			</PropertyServiceProvider.Provider>
		);
		const view = render(tree());
		await waitFor(() => expect(service?.properties.get(shared.id)?.name).toBe("Shared definition"));
		expect(service?.articleProperties[0]).toEqual({ ...shared, value: ["filled"] });
		mockTemplateProperties = [];
		mockArticleProperties = [];
		mockArticlePath = "ordinary.md";
		view.rerender(tree());
		await waitFor(() => expect(service?.properties.get(local.id)?.name).toBe("Local definition"));
		expect(service?.articleProperties).toEqual([]);
	});

	it("preserves locally updated article values when catalog properties are reordered", async () => {
		const first = property("first");
		const second = property("second");
		mockCatalogProperties = [first, second];
		mockArticleProperties = [
			{ id: first.id, value: ["stored first"] },
			{ id: second.id, value: ["stored second"] },
		];
		let service: PropertyService | undefined;
		const Consumer = () => {
			service = PropertyServiceProvider.value;
			return null;
		};
		const view = render(
			<PropertyServiceProvider.Provider>
				<Consumer />
			</PropertyServiceProvider.Provider>,
		);

		await waitFor(() => expect(service?.articleProperties).toHaveLength(2));
		act(() => {
			service?.setArticleProperties([
				{ ...first, value: ["local first"] },
				{ ...second, value: ["local second"] },
			]);
		});

		mockCatalogProperties = [second, first];
		view.rerender(
			<PropertyServiceProvider.Provider>
				<Consumer />
			</PropertyServiceProvider.Provider>,
		);

		await waitFor(() => expect(service?.articleProperties.map(({ id }) => id)).toEqual([second.id, first.id]));
		expect(service?.articleProperties.map(({ value }) => value)).toEqual([["local second"], ["local first"]]);
	});

	it("resets local property values when switching between articles with shallow-equal properties", async () => {
		const first = property("first");
		const emptyArticleProperties: PropertyValue[] = [];
		mockCatalogProperties = [first];
		mockArticleProperties = emptyArticleProperties;
		mockArticlePath = "article-a.md";
		let service: PropertyService | undefined;
		const mounted = jest.fn();
		const Consumer = () => {
			service = PropertyServiceProvider.value;
			useEffect(() => {
				mounted();
			}, []);
			return null;
		};
		const view = render(
			<PropertyServiceProvider.Provider>
				<Consumer />
			</PropertyServiceProvider.Provider>,
		);

		act(() => service?.setArticleProperties([{ ...first, value: ["article A value"] }]));
		await waitFor(() => expect(service?.articleProperties).toHaveLength(1));

		mockArticlePath = "article-b.md";
		view.rerender(
			<PropertyServiceProvider.Provider>
				<Consumer />
			</PropertyServiceProvider.Provider>,
		);

		await waitFor(() => expect(service?.articleProperties).toEqual([]));
		expect(mounted).toHaveBeenCalledTimes(1);
	});
});
