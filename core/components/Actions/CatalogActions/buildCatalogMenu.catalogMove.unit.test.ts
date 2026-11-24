import { buildCatalogMenu } from "./buildCatalogMenu";
import type { CatalogActionsContextValue } from "./CatalogActionsContext";

jest.mock("@core-ui/PlatformService", () => ({
	...jest.requireActual("@core-ui/PlatformService"),
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	PlatformServiceNew: { isWeb: true, isDesktop: false, isDocPortal: false, isStatic: false, isStaticCli: false },
}));

const context = (gesCloudEnabled: boolean) =>
	({
		catalogName: "docs",
		canConfigure: true,
		hasSource: true,
		hasWorkspaceGesUrl: false,
		gesCloudEnabled,
		isArticleExist: true,
		isAiEnabled: false,
		renderDeleteCatalog: false,
		isMac: false,
		isReadOnly: false,
		itemLinks: [],
	}) as unknown as CatalogActionsContextValue;

const catalogMove = (gesCloudEnabled: boolean) =>
	buildCatalogMenu(context(gesCloudEnabled)).find((item) => item.id === "catalog-move");

describe("Catalog move in the catalog menu", () => {
	test("is shown outside GES Cloud", () => {
		expect(catalogMove(false)?.visible).toBe(true);
	});

	test("is hidden in GES Cloud", () => {
		expect(catalogMove(true)?.visible).toBe(false);
	});
});
