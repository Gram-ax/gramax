import Path from "@core/FileProvider/Path/Path";
import { type Property, PropertyTypes } from "@ext/properties/models";
import { CatalogItemLookup } from "./catalogPaths";
import { CatalogPropertiesDocument } from "./catalogProperties";

const state: Property = {
	id: "State",
	name: "Статус",
	type: PropertyTypes.enum,
	values: ["open", "done"],
	style: "blue" as Property["style"],
};
const docs: Property = { id: "Docs", name: "Docs", type: PropertyTypes.flag };

const article = (fileName: string, properties: ({ id: string; value?: string[] } | { name: string })[]) => ({
	ref: { path: new Path(`docs/${fileName}`) },
	props: { properties },
	getTitle: () => fileName,
});

type TestArticle = ReturnType<typeof article>;

const createCatalog = (properties: Property[], articles: TestArticle[] = []) => ({
	name: "docs",
	behavior: {},
	props: { properties, filterProperty: "State" },
	updateProps: jest.fn(async ({ properties: next }: { properties: Property[] }) => {
		const ids = new Set(next.map((property) => property.id));
		for (const item of articles) {
			item.props.properties = item.props.properties.filter((entry) =>
				ids.has("id" in entry ? entry.id : entry.name),
			);
		}
	}),
	updateItemProps: jest.fn(async (item: TestArticle, props: TestArticle["props"]) => {
		item.props = props;
	}),
	getItems: (): TestArticle[] => articles,
	deref: { getItems: () => articles },
	getRootCategoryRef: () => ({ path: new Path("docs/.doc-root.yaml") }),
	getRepositoryRelativePath: (ref: { path: Path }) => new Path(ref.path.value.replace(/^docs\//, "")),
});

const write = (catalog: ReturnType<typeof createCatalog>, markdown: string) =>
	CatalogPropertiesDocument.write({ resourceUpdaterFactory: {} } as never, {} as never, catalog as never, markdown);

describe("CatalogPropertiesDocument", () => {
	beforeEach(() => {
		jest.spyOn(CatalogItemLookup, "canRead").mockReturnValue(true);
	});

	test("shows definitions without the system hierarchy property and article-only fields", () => {
		const markdown = CatalogPropertiesDocument.toAgentMarkdown({
			properties: [
				{ ...state, value: ["open"] },
				docs,
				{ id: "hierarchy", name: "hierarchy", type: PropertyTypes.enum },
			],
			filterProperty: "State",
		});

		expect(markdown).toBe(
			[
				"---",
				"properties:",
				"  - id: State",
				"    name: Статус",
				"    type: Enum",
				"    values:",
				"      - open",
				"      - done",
				"    style: blue",
				"  - id: Docs",
				"    name: Docs",
				"    type: Flag",
				"filterProperty: State",
				"---",
				"",
			].join("\n"),
		);
	});

	test("reads back what it shows", () => {
		const markdown = CatalogPropertiesDocument.toAgentMarkdown({ properties: [state, docs] });

		expect(CatalogPropertiesDocument.parse(markdown)).toEqual({ properties: [state, docs], filterProperty: null });
	});

	test("gives a new property without id a generated id, as the UI does", () => {
		const [property] = CatalogPropertiesDocument.parse(
			"---\nproperties:\n  - {name: Срок, type: Date}\n---\n",
		).properties;

		expect(property).toEqual({ id: expect.stringMatching(/^[A-Za-z0-9]{5}$/), name: "Срок", type: "Date" });
	});

	test.each([
		["text after the frontmatter", "---\nproperties: []\n---\nтекст", "has no body"],
		[
			"a repeated id",
			"---\nproperties:\n  - {id: A, name: A, type: Flag}\n  - {id: A, name: B, type: Flag}\n---\n",
			"Duplicate property id: A",
		],
		[
			"values on a Flag",
			"---\nproperties:\n  - {id: A, name: A, type: Flag, values: [x]}\n---\n",
			"only Enum and Many have values",
		],
		["an Enum without values", "---\nproperties:\n  - {id: A, name: A, type: Enum}\n---\n", "Enum needs values"],
		["an unknown type", "---\nproperties:\n  - {id: A, name: A, type: Select}\n---\n", "type must be one of"],
		[
			"an unknown style",
			"---\nproperties:\n  - {id: A, name: A, type: Flag, style: navy}\n---\n",
			"style must be one of",
		],
		["a BlockMd property", "---\nproperties:\n  - {id: A, name: A, type: BlockMd}\n---\n", "type must be one of"],
		[
			"the system hierarchy property",
			"---\nproperties:\n  - {id: Hierarchy, name: Иерархия, type: Flag}\n---\n",
			"hierarchy is a system property",
		],
		["filterProperty that is not a property", "---\nproperties: []\nfilterProperty: A\n---\n", "filterProperty A"],
	])("rejects %s", (_, markdown, message) => {
		expect(() => CatalogPropertiesDocument.parse(markdown)).toThrow(message);
	});

	test("removes a deleted property and value from articles before the catalog reload hides them", async () => {
		const a = article("a.md", [{ id: "State", value: ["open"] }, { id: "Docs" }]);
		const b = article("b.md", [{ id: "State", value: ["done"] }]);
		const catalog = createCatalog([state, docs], [a, b]);
		const next: Property = { ...state, name: "Состояние", values: ["done", "review"] };

		const result = await write(catalog, CatalogPropertiesDocument.toAgentMarkdown({ properties: [next] }));

		expect(catalog.updateProps).toHaveBeenCalledWith({ properties: [next], filterProperty: null }, {});
		expect(a.props.properties).toEqual([]);
		expect(b.props.properties).toEqual([{ id: "State", value: ["done"] }]);
		expect(result).toEqual({
			removedFrom: [
				{
					id: "State",
					values: ["open"],
					itemsTotal: 1,
					items: [{ catalogName: "docs", itemPath: "a", title: "a.md" }],
				},
				{ id: "Docs", itemsTotal: 1, items: [{ catalogName: "docs", itemPath: "a", title: "a.md" }] },
			],
		});
	});

	test("removes the whole Many property from an article that had a removed value, as the UI does", async () => {
		const assignee: Property = {
			id: "assignee",
			name: "Исполнитель",
			type: PropertyTypes.many,
			values: ["Алла", "Паша"],
		};
		const a = article("a.md", [{ id: "assignee", value: ["Алла", "Паша"] }]);
		const catalog = createCatalog([assignee], [a]);

		await write(
			catalog,
			CatalogPropertiesDocument.toAgentMarkdown({ properties: [{ ...assignee, values: ["Паша"] }] }),
		);

		expect(catalog.updateItemProps).toHaveBeenCalledWith(a, { properties: [] }, {});
	});

	test("reports only articles the user can read", async () => {
		const hidden = article("hidden.md", [{ id: "Docs" }]);
		const catalog = createCatalog([docs], [article("a.md", [{ id: "Docs" }]), hidden]);
		jest.spyOn(CatalogItemLookup, "canRead").mockImplementation((_, __, item) => item !== (hidden as never));

		const result = await write(catalog, CatalogPropertiesDocument.toAgentMarkdown({ properties: [] }));

		expect(hidden.props.properties).toEqual([]);
		expect(result).toEqual({
			removedFrom: [
				{ id: "Docs", itemsTotal: 1, items: [{ catalogName: "docs", itemPath: "a", title: "a.md" }] },
			],
		});
	});

	test("removes a property from articles that the catalog view hides", async () => {
		const outsideView = article("b.md", [{ id: "Docs" }]);
		const catalog = createCatalog([docs], [article("a.md", [{ id: "Docs" }]), outsideView]);
		catalog.getItems = () => [];

		await write(catalog, CatalogPropertiesDocument.toAgentMarkdown({ properties: [] }));

		expect(catalog.updateItemProps).toHaveBeenCalledWith(outsideView, { properties: [] }, {});
	});

	test("reports nothing when a rename keeps ids and values", async () => {
		const catalog = createCatalog([state], [article("a.md", [{ id: "State", value: ["open"] }])]);

		const result = await write(
			catalog,
			CatalogPropertiesDocument.toAgentMarkdown({ properties: [{ ...state, name: "Состояние" }] }),
		);

		expect(result).toEqual({});
		expect(catalog.updateItemProps).not.toHaveBeenCalled();
	});

	test("gives a property stored without id its name as id and finds articles that reference it by name", async () => {
		const legacy = { name: "Legacy", type: PropertyTypes.flag } as Property;
		const catalog = createCatalog([legacy, docs], [article("a.md", [{ name: "Legacy" }])]);
		const markdown = CatalogPropertiesDocument.toAgentMarkdown({ properties: [legacy] });

		expect(CatalogPropertiesDocument.parse(markdown).properties[0]).toEqual({ ...legacy, id: "Legacy" });
		expect(await write(catalog, CatalogPropertiesDocument.toAgentMarkdown({ properties: [docs] }))).toEqual({
			removedFrom: [
				{ id: "Legacy", itemsTotal: 1, items: [{ catalogName: "docs", itemPath: "a", title: "a.md" }] },
			],
		});
	});

	test("keeps template-only properties the agent does not see", async () => {
		const description: Property = { id: "Description", name: "Описание", type: PropertyTypes.blockMd };
		const a = article("a.md", [{ id: "Description", value: ["текст"] }]);
		const catalog = createCatalog([state, description], [a]);
		const markdown = CatalogPropertiesDocument.toAgentMarkdown(catalog.props);

		const result = await write(catalog, markdown.replace("Статус", "Состояние"));

		expect(markdown).not.toContain("Description");
		expect(catalog.updateProps).toHaveBeenCalledWith(
			{ properties: [{ ...state, name: "Состояние" }, description], filterProperty: "State" },
			{},
		);
		expect(a.props.properties).toEqual([{ id: "Description", value: ["текст"] }]);
		expect(result).toEqual({});
	});

	test("rejects a property whose id is taken by a template-only property", async () => {
		const description: Property = { id: "Description", name: "Описание", type: PropertyTypes.blockMd };
		const catalog = createCatalog([description]);

		await expect(
			write(catalog, "---\nproperties:\n  - {id: Description, name: Описание, type: Text}\n---\n"),
		).rejects.toThrow("Property id Description is taken by a template property");
		expect(catalog.updateProps).not.toHaveBeenCalled();
	});

	test("does not save an invalid document", async () => {
		const catalog = createCatalog([state]);

		await expect(write(catalog, "---\nproperties:\n  - {id: A, type: Flag}\n---\n")).rejects.toThrow(
			"name must be a non-empty string",
		);
		expect(catalog.updateProps).not.toHaveBeenCalled();
	});
});
