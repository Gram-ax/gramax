import { buildCatalogMenu, type MenuItemDescriptorApp } from "@components/Actions/CatalogActions/buildCatalogMenu";
import { renderMenuItems } from "@components/Actions/CatalogActions/CatalogActions";
import type { CatalogActionsContextValue } from "@components/Actions/CatalogActions/CatalogActionsContext";
import { PlatformServiceNew } from "@core-ui/PlatformService";
import type { ReactElement } from "react";

jest.mock("@core-ui/PlatformService", () => ({
	...jest.requireActual("@core-ui/PlatformService"),
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	PlatformServiceNew: {
		get isWeb() {
			return true;
		},
		get isDesktop() {
			return false;
		},
		isDocPortal: false,
		isStatic: false,
		isStaticCli: false,
	},
}));

const context = (overrides: Partial<CatalogActionsContextValue> = {}): CatalogActionsContextValue => ({
	catalogName: "catalog",
	sourceName: "source",
	canConfigure: true,
	canConfigureCatalog: true,
	canManagePersonalSubscription: true,
	canEditContent: true,
	canConfigureWorkspace: true,
	hasSource: true,
	hasWorkspaceGesUrl: true,
	gesCloudEnabled: false,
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
	afterEach(() => jest.restoreAllMocks());

	test.each(["web", "desktop", "docportal", "static", "cli"])(
		"notification settings are editor-only on %s",
		(platform) => {
			jest.spyOn(PlatformServiceNew, "isWeb", "get").mockReturnValue(platform === "web");
			jest.spyOn(PlatformServiceNew, "isDesktop", "get").mockReturnValue(platform === "desktop");
			const ids = renderedIds(buildCatalogMenu(context({ canConfigure: false })));
			const isEditor = platform === "web" || platform === "desktop";
			expect(ids.includes("catalog-settings")).toBe(isEditor);
			expect(ids.includes("subscription-settings")).toBe(isEditor);
		},
	);

	test("puts subscription settings first for an ordinary catalog", () => {
		const ids = renderedIds(buildCatalogMenu(context())).filter(
			(id) => id !== "navigation-title" && !id.startsWith("separator-"),
		);
		expect(ids[0]).toBe("subscription-settings");
	});

	test("limits the workspace tools catalog to healthcheck and reload even with subscription permission", () => {
		const ids = renderedIds(
			buildCatalogMenu(context({ limitedActions: true, canManagePersonalSubscription: true })),
		);
		expect(ids.filter((id) => id !== "navigation-title" && !id.startsWith("separator-"))).toEqual([
			"healthcheck",
			"workspace-tools",
		]);
	});

	test.each([false, true])("unpublished catalog keeps only ordinary settings (can configure: %s)", (canConfigure) => {
		const menu = buildCatalogMenu(context({ hasSource: false, canConfigure }));
		expect(menu.find((item) => item.id === "catalog-settings")?.visible).toBe(canConfigure);
		expect(renderedIds(menu)).not.toContain("subscription-settings");
	});

	test("a reader cannot open subscription settings from the catalog menu", () => {
		const menu = buildCatalogMenu(context({ canConfigure: false, canManagePersonalSubscription: false }));
		expect(menu.find((item) => item.id === "catalog-settings")?.visible).toBe(false);
		expect(renderedIds(menu)).not.toContain("subscription-settings");
	});

	test.each(["catalog:commit-b9c131", "catalog~commit-b9c131"])(
		"does not offer subscription settings on snapshot %s",
		(catalogName) => {
			jest.spyOn(PlatformServiceNew, "isWeb", "get").mockReturnValue(true);
			const menu = buildCatalogMenu(context({ catalogName, isReadOnly: true }));
			expect(menu.find((item) => item.id === "catalog-settings")?.visible).toBe(false);
			expect(renderedIds(menu)).not.toContain("subscription-settings");
		},
	);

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
