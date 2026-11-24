/** @jest-environment node */

import { releasePull, tryAcquirePull } from "@core/AutoPull/PullDebounce";
import Path from "@core/FileProvider/Path/Path";
import CatalogEntry from "@core/FileStructue/Catalog/CatalogEntry";
import CatalogRegistry from "@core/FileStructue/Catalog/CatalogRegistry";
import type FileStructure from "@core/FileStructue/FileStructure";
import { Workspace } from "@ext/workspace/Workspace";

const makeWorkspace = () => {
	const fp = { delete: jest.fn(async () => undefined) };
	const fs = { fp, catalogRegistry: new CatalogRegistry() };
	const WorkspaceClass = Workspace as unknown as new (...args: unknown[]) => Workspace;
	const workspace = new WorkspaceClass("/ws", null, fs, {}, null);
	const catalog = { name: "docs", repo: { path: new Path("docs") }, setRepository: jest.fn() };
	workspace.addCatalogEntry(
		new CatalogEntry({
			name: "docs",
			basePath: new Path("docs"),
			rootCaterogyRef: { path: new Path("docs/.doc-root.yaml"), storageId: "disk" },
			props: {},
			load: async () => catalog as never,
			isReadOnly: false,
			fs: { events: {} } as FileStructure,
		}),
	);
	return { workspace, fp };
};

const tick = () => new Promise((resolve) => setTimeout(resolve, 250));

describe("Removing a catalog while its folder is in use", () => {
	afterEach(() => releasePull("docs"));

	test("waits for the running fetch before deleting the folder", async () => {
		const { workspace, fp } = makeWorkspace();
		expect(tryAcquirePull("docs")).toBe(true);

		const removal = workspace.removeCatalog("docs");
		await tick();
		expect(fp.delete).not.toHaveBeenCalled();

		releasePull("docs");
		await removal;
		expect(fp.delete).toHaveBeenCalledWith(new Path("docs"), false);
		expect(workspace.getAllCatalogs().has("docs")).toBe(false);
	});

	test("keeps fetches out until the catalog is forgotten", async () => {
		const { workspace, fp } = makeWorkspace();
		let fetchStartedDuringDelete: boolean | undefined;
		fp.delete.mockImplementation(async () => {
			fetchStartedDuringDelete = tryAcquirePull("docs");
		});

		await workspace.removeCatalog("docs");

		expect(fetchStartedDuringDelete).toBe(false);
		expect(tryAcquirePull("docs")).toBe(true);
	});
});
