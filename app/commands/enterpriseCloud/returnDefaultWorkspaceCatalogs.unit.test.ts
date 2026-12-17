import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import type { ClientWorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import { returnDefaultWorkspaceCatalogs } from "./returnDefaultWorkspaceCatalogs";

describe("Returning Default Space catalogs to the Cloud workspace", () => {
	let root: string;
	beforeEach(() => jest.spyOn(RepositoryProvider, "resetRepo").mockResolvedValue(undefined));
	afterEach(() => {
		rmSync(root, { recursive: true, force: true });
		jest.restoreAllMocks();
	});

	const setup = () => {
		root = mkdtempSync(join(tmpdir(), "gx-return-"));
		const sourceFp = new DiskFileProvider(new Path(join(root, "default")));
		const targetFp = new DiskFileProvider(new Path(join(root, "cloud")));
		const moved = jest.spyOn(sourceFp, "move").mockResolvedValue(undefined);
		const workspaces = {
			"/default": { getCatalogDirNames: () => ["notes", "kb"], getFileProvider: () => ({ at: () => sourceFp }) },
			"/cloud": { getCatalogDirNames: () => ["kb"], getFileProvider: () => ({ at: () => targetFp }) },
		};
		const loadCatalogByPath = jest.fn(async (path: Path) => ({ name: path.value }));
		const cloudWorkspace = {
			path: () => "/cloud",
			loadCatalogByPath,
		};
		const app = {
			wm: {
				defaultPath: () => new Path("/default"),
				getWorkspaceConfig: () => ({}),
				maybeCurrent: () => cloudWorkspace,
				getUnintializedWorkspace: async (path: string) => workspaces[path],
			},
		};
		return { app: app as never, moved, loadCatalogByPath };
	};

	const cloudOf = (url: string) =>
		({ path: "/cloud", name: "Cloud", enterpriseCloud: { url } }) as ClientWorkspaceConfig;

	test("moves every catalog folder into the open Cloud workspace and suffixes a taken name", async () => {
		const { app, moved, loadCatalogByPath } = setup();

		await expect(returnDefaultWorkspaceCatalogs(app, cloudOf("https://zpie8.gram.ax"))).resolves.toBe(true);

		expect(moved).toHaveBeenCalledWith(new Path("notes"), new Path("notes"), expect.anything());
		expect(moved).toHaveBeenCalledWith(new Path("kb"), new Path("kb-2"), expect.anything());
		expect(loadCatalogByPath.mock.calls.map(([path]) => path.value)).toEqual(["notes", "kb-2"]);
	});

	test("leaves Default Space alone for other organizations", async () => {
		const { app, moved } = setup();

		await expect(returnDefaultWorkspaceCatalogs(app, cloudOf("https://other.gram.ax"))).resolves.toBe(false);

		expect(moved).not.toHaveBeenCalled();
	});
});
