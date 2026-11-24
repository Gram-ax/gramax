import { buildCatalogMenu } from "./buildCatalogMenu";
import type { CatalogActionsContextValue } from "./CatalogActionsContext";

jest.mock("@ext/toggleFeatures/features", () => ({
	...jest.requireActual("@ext/toggleFeatures/features"),
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	feature: () => true,
}));
jest.mock("@core-ui/PlatformService", () => ({
	...jest.requireActual("@core-ui/PlatformService"),
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	PlatformServiceNew: { isDesktop: false, isDocPortal: true, isStatic: false, isStaticCli: false },
}));

const context = (isReadOnly: boolean) =>
	({
		catalogName: "docs",
		canConfigure: true,
		hasSource: true,
		hasWorkspaceGesUrl: false,
		isArticleExist: true,
		isAiEnabled: false,
		isAgentAvailable: false,
		renderDeleteCatalog: false,
		isMac: false,
		isReadOnly,
		cloudServiceUrl: "https://cloud.example",
		itemLinks: [],
	}) as unknown as CatalogActionsContextValue;

const publishToCloud = (isReadOnly: boolean) =>
	buildCatalogMenu(context(isReadOnly))
		.flatMap((item) => [item, ...(item.children ?? [])])
		.find((item) => item.id === "publish-to-cloud");

describe("Publish to cloud in the catalog menu", () => {
	test("is hidden where the app is read-only, because the server refuses the upload there", () => {
		expect(publishToCloud(true)?.visible).toBe(false);
	});

	test("is offered where the catalog can be edited", () => {
		expect(publishToCloud(false)?.visible).toBe(true);
	});
});
