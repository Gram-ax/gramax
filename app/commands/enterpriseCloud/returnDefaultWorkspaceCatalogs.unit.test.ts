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
		const addCatalog = jest.fn();
		const cloudWorkspace = {
			path: () => "/cloud",
			addCatalog,
			getFileStructure: () => ({ getCatalogByPath: async (path: Path) => ({ name: path.value }) }),
		};
		const app = {
			wm: {
				defaultPath: () => new Path("/default"),
				getWorkspaceConfig: () => ({}),
				maybeCurrent: () => cloudWorkspace,
				getUnintializedWorkspace: async (path: string) => workspaces[path],
			},
		};
		return { app: app as never, moved, addCatalog };
	};

	const cloudOf = (url: string) =>
		({ path: "/cloud", name: "Cloud", enterpriseCloud: { url } }) as ClientWorkspaceConfig;

	test("moves every catalog folder into the open Cloud workspace and suffixes a taken name", async () => {
		const { app, moved, addCatalog } = setup();

		await expect(returnDefaultWorkspaceCatalogs(app, cloudOf("https://zpie8.gram.ax"))).resolves.toBe(true);

		expect(moved).toHaveBeenCalledWith(new Path("notes"), new Path("notes"), expect.anything());
		expect(moved).toHaveBeenCalledWith(new Path("kb"), new Path("kb-2"), expect.anything());
		expect(addCatalog.mock.calls.map(([catalog]) => catalog.name)).toEqual(["notes", "kb-2"]);
	});

	test("leaves Default Space alone for other organizations", async () => {
		const { app, moved } = setup();

		await expect(returnDefaultWorkspaceCatalogs(app, cloudOf("https://other.gram.ax"))).resolves.toBe(false);

		expect(moved).not.toHaveBeenCalled();
	});
});
