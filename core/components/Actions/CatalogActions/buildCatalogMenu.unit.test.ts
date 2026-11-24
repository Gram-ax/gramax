import { buildCatalogMenu, type MenuItemDescriptorApp } from "@components/Actions/CatalogActions/buildCatalogMenu";
import { renderMenuItems } from "@components/Actions/CatalogActions/CatalogActions";
import type { CatalogActionsContextValue } from "@components/Actions/CatalogActions/CatalogActionsContext";
import type { ReactElement } from "react";

const context = (overrides: Partial<CatalogActionsContextValue> = {}): CatalogActionsContextValue => ({
	catalogName: "catalog",
	sourceName: "source",
	canConfigure: true,
	canConfigureCatalog: true,
	canEditContent: true,
	hasSource: true,
	hasWorkspaceGesUrl: true,
	gesCloudEnabled: false,
	isStorageConnected: true,
	isArticleExist: true,
	isAiEnabled: true,
	isLegacyAiAvailable: true,
	renderDeleteCatalog: true,
	isMac: false,
	isReadOnly: false,
	limitedActions: false,
	cloudServiceUrl: "https://cloud",
	itemLinks: [],
	onToggleTab: () => {},
	pluginContext: {
		catalogName: "catalog",
		isReadOnly: false,
		canConfigureCatalog: true,
		isArticleExist: true,
		isAiEnabled: true,
	},
	...overrides,
});

const collectIdsByLevel = (items: MenuItemDescriptorApp[]): string[][] => [
	items.map((item) => item.id),
	...items.flatMap((item) => (item.children?.length ? collectIdsByLevel(item.children) : [])),
];

const renderedIds = (items: MenuItemDescriptorApp[]) =>
	(renderMenuItems(items) as ReactElement[]).map((element) => element.key);

describe("Catalog actions menu", () => {
	test("ids are unique among siblings — React renders them as keys", () => {
		for (const ids of collectIdsByLevel(buildCatalogMenu(context()))) {
			expect(ids).toEqual([...new Set(ids)]);
		}
	});

	test("ids stay unique when a read-only catalog hides most of the items", () => {
		for (const ids of collectIdsByLevel(buildCatalogMenu(context({ isReadOnly: true })))) {
			expect(ids).toEqual([...new Set(ids)]);
		}
	});

	test("every group opens with its own separator", () => {
		const separators = buildCatalogMenu(context())
			.map((item) => item.id)
			.filter((id) => id.startsWith("separator"));

		expect(separators).toEqual([
			"separator-catalog-actions",
			"separator-tools",
			"separator-export",
			"separator-healthcheck",
			"separator-delete",
		]);
	});

	test("shows an item that omits the visible flag — the plugin SDK declares it optional", () => {
		expect(renderedIds([{ id: "notes", component: () => "Notes" }])).toEqual(["notes"]);
	});

	test("hides an item marked invisible", () => {
		expect(renderedIds([{ id: "notes", component: () => "Notes", visible: false }])).toEqual([]);
	});
});
