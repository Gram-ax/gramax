/** @jest-environment node */
import Path from "@core/FileProvider/Path/Path";
import CatalogRegistry from "@core/FileStructue/Catalog/CatalogRegistry";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { type CatalogSource, Workspace } from "@ext/workspace/Workspace";

const source = (repositoryName: string): CatalogSource => ({
	sourceName: "git.test",
	sourceType: SourceType.gitLab,
	group: "g",
	repositoryName,
});

const makeWorkspace = (clone: jest.Mock, fp: object = { exists: async () => false }) => {
	const catalogRegistry = new CatalogRegistry();
	catalogRegistry.register({ path: new Path(".tools/kit"), name: "kit" });
	const fs = { catalogRegistry, fp };
	const rp = { getSourceData: () => ({ sourceType: SourceType.gitLab }), clone };
	const WorkspaceClass = Workspace as unknown as new (...args: unknown[]) => Workspace;
	return new WorkspaceClass("/ws", null, fs, rp, null);
};

const credentials = { ctx: {} as never };

describe("Workspace.cloneCatalog", () => {
	test("clones into no folder outside the workspace", async () => {
		const workspace = makeWorkspace(jest.fn());

		for (const path of ["../kit", "/abs/kit", ".tools/../kit"])
			await expect(
				workspace.cloneCatalog({ path: new Path(path), name: "kit", source: source("kit"), credentials }),
			).rejects.toThrow("is not a folder inside the workspace");
	});

	test("cleans up no folder outside the workspace", async () => {
		const fp = { exists: async () => true, delete: jest.fn() };
		const workspace = makeWorkspace(jest.fn(), fp);

		for (const path of ["..", "../kit", "/abs/kit"])
			await expect(workspace.removeCatalogByPath(new Path(path), true)).rejects.toThrow(
				"is not a folder inside the workspace",
			);
		expect(fp.delete).not.toHaveBeenCalled();
	});

	test("removes sibling catalogs whose folders differ in case only, but no folder holding a deeper one", async () => {
		const withCatalogs = (...folders: string[]) => {
			const fp = { exists: async () => true, delete: jest.fn(async (_path: Path) => undefined) };
			const workspace = makeWorkspace(jest.fn(), fp);
			for (const folder of folders)
				workspace.addCatalogEntry({
					name: folder,
					basePath: new Path(folder),
					repo: { unsubscribeEvents: () => undefined },
					onBasePathChange: () => () => undefined,
				} as never);
			return { workspace, deleted: () => fp.delete.mock.calls.map(([path]) => path.value) };
		};

		const siblings = withCatalogs("Docs", "docs");
		await siblings.workspace.removeCatalogByPath(new Path("Docs"));
		await siblings.workspace.removeCatalogByPath(new Path("docs"));
		expect(siblings.deleted()).toEqual(["Docs", "docs"]);

		const nested = withCatalogs("docs", "DOCS/inner");
		await expect(nested.workspace.removeCatalogByPath(new Path("docs"))).rejects.toThrow("holds another catalog");
		expect(nested.deleted()).toEqual([]);
	});

	test("refuses a second clone of another repository into a folder being cloned into", async () => {
		let finish: () => void;
		const clone = jest.fn(() => new Promise((resolve) => (finish = () => resolve({ status: "done" }))));
		const workspace = makeWorkspace(clone);
		const args = { path: new Path(".tools/kit"), name: "kit", credentials };

		const first = workspace.cloneCatalog({ ...args, source: source("kit") });
		await new Promise((resolve) => setTimeout(resolve, 0));
		const same = workspace.cloneCatalog({ ...args, source: source("kit") });
		const other = await workspace.cloneCatalog({ ...args, source: source("other") });
		finish();

		expect(other).toEqual({ ok: false, error: t("catalog.error.clone-in-progress") });
		expect(await first).toEqual({ ok: true });
		expect(await same).toEqual({ ok: true });
		expect(clone).toHaveBeenCalledTimes(1);
	});

	test("looks for the clone going in a folder by the folder, whatever the catalog in it is named", () => {
		const findGoingCloneAt = jest.fn((_folder: Path): null => null);
		const fp = { exists: async () => false, default: () => ({ rootPath: new Path("/ws") }) };
		const workspace = makeWorkspace(jest.fn(), fp);
		Reflect.set(Reflect.get(workspace, "_rp"), "findGoingCloneAt", findGoingCloneAt);

		workspace.goingCloneAt(new Path(".tools/kit"));

		expect(findGoingCloneAt.mock.calls.map(([folder]) => folder.value)).toEqual(["/ws/.tools/kit"]);
	});

	test("tells the reason a clone failed, not only that it did", async () => {
		const reason = new Error("No space left on device");
		const generic = new DefaultError(t("git.clone.error.generic"), reason, { showCause: true });
		const workspace = makeWorkspace(jest.fn(async () => ({ status: "error", error: generic })));

		const result = await workspace.cloneCatalog({
			path: new Path(".tools/kit"),
			name: "kit",
			source: source("kit"),
			credentials,
		});

		expect(result).toEqual({ ok: false, error: "No space left on device" });
	});

	test("tells the reason from an error that arrives as plain data", async () => {
		const clone = async (error: unknown) => {
			const workspace = makeWorkspace(jest.fn(async () => ({ status: "error", error })));
			return await workspace.cloneCatalog({
				path: new Path(".tools/kit"),
				name: "kit",
				source: source("kit"),
				credentials,
			});
		};

		expect(await clone({ message: "Repository not found" })).toEqual({ ok: false, error: "Repository not found" });
		expect(await clone(null)).toEqual({ ok: false, error: t("git.clone.error.cannot-clone") });
	});
});
