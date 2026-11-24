/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import type { EnterpriseCloudConfig } from "@app/config/AppConfig";
import type Context from "@core/Context/Context";
import { getWorkspaceLfsDivergence } from "@ext/enterprise/lfs/workspaceLfsMigration";
import WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import isCatalogReadOnly from "@ext/workspace/utils/isCatalogReadOnly";
import checkWorkspaceLfsDivergence from "./checkWorkspaceLfsDivergence";

jest.mock("@ext/enterprise/lfs/workspaceLfsMigration", () => ({ getWorkspaceLfsDivergence: jest.fn() }));
jest.mock("@ext/git/core/Repository/WorkdirRepository", () => ({ __esModule: true, default: class {} }));
jest.mock("@ext/workspace/utils/isCatalogReadOnly", () => ({ __esModule: true, default: jest.fn() }));

const divergence = { added: ["*.png"], removed: [], legacyStaged: false };

const run = async (cloud: EnterpriseCloudConfig, workspaceUrl?: string) => {
	const repo = Object.create(WorkdirRepository.prototype);
	repo.storage = { getSourceName: async () => "source" };
	Reflect.set(checkWorkspaceLfsDivergence, "_app", {
		wm: {
			current: () => ({
				config: async () => ({ enterpriseCloud: { url: workspaceUrl } }),
				getContextlessCatalog: async () => ({ repo }),
			}),
		},
		rp: { getSourceData: () => ({ token: "token" }) },
		enterpriseCloudManager: { getConfig: async () => cloud },
	});
	return checkWorkspaceLfsDivergence.do({ ctx: {} as Context, catalogName: "catalog" });
};

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(getWorkspaceLfsDivergence).mockResolvedValue(divergence);
	jest.mocked(isCatalogReadOnly).mockResolvedValue(false);
});

test.each([
	{ cloud: { url: "https://cloud.example", enabled: true }, workspaceUrl: "https://org.cloud.example", auto: true },
	{ cloud: { url: "https://cloud.example", enabled: false }, workspaceUrl: "https://org.cloud.example", auto: false },
	{ cloud: { url: "https://cloud.example" }, workspaceUrl: "https://org.cloud.example", auto: false },
	{ cloud: { enabled: true }, workspaceUrl: "https://org.cloud.example", auto: false },
	{ cloud: { url: "https://cloud.example", enabled: true }, workspaceUrl: undefined, auto: true },
])("auto migration is $auto with cloud=$cloud and workspace=$workspaceUrl", async ({ cloud, workspaceUrl, auto }) => {
	expect(await run(cloud, workspaceUrl)).toEqual({ ...divergence, autoMigrate: auto });
});

test("a read-only Cloud catalog never requests migration", async () => {
	jest.mocked(isCatalogReadOnly).mockResolvedValue(true);

	expect(await run({ url: "https://cloud.example", enabled: true }, "https://org.cloud.example")).toEqual({
		added: [],
		removed: [],
		legacyStaged: false,
	});
	expect(getWorkspaceLfsDivergence).not.toHaveBeenCalled();
});
