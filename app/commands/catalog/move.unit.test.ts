import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import t from "@ext/localization/locale/translate";
import move from "./move";

describe("catalog/move", () => {
	let root: string;
	afterEach(() => rmSync(root, { recursive: true, force: true }));

	const setup = (isRegistered: boolean) => {
		root = mkdtempSync(join(tmpdir(), "gx-move-"));
		const sourceFp = new DiskFileProvider(new Path(root));
		const targetFp = new DiskFileProvider(new Path(join(root, "target")));
		const moved = jest.spyOn(sourceFp, "move").mockResolvedValue(undefined);
		const catalog = { name: "kb", basePath: new Path(".tools/kb"), props: { title: "Kb" }, updateProps: jest.fn() };
		const source = {
			path: () => "/source",
			config: async () => ({}),
			getContextlessCatalog: async () => catalog,
			getBaseCatalog: async () => catalog,
			isRegisteredCatalog: () => isRegistered,
			removeCatalog: jest.fn(),
			getFileProvider: () => ({ at: () => sourceFp }),
		};
		const replaced = jest.fn();
		const target = {
			getCatalogDirNames: () => ["kb"],
			getFileProvider: () => ({ at: () => targetFp, delete: replaced }),
		};
		Reflect.set(move, "_app", {
			wm: { current: () => source, getUnintializedWorkspace: async () => target },
			resourceUpdaterFactory: { withContext: () => null },
		});
		return { moved, catalog, replaced };
	};

	const moveKb = () =>
		move.do({
			ctx: null,
			sourceCatalogName: "kb",
			targetCatalogName: "kb",
			targetWorkspacePath: "/target",
			conflictResolution: "replace",
		});

	test("moves the catalog's own folder, not a folder named like the catalog", async () => {
		const { moved, replaced } = setup(false);

		await moveKb();

		expect(replaced).toHaveBeenCalledWith(new Path("kb"));
		expect(moved).toHaveBeenCalledWith(new Path(".tools/kb"), new Path("kb"), expect.anything());
	});

	test("moves no catalog the workspace registered and keeps the one it would replace", async () => {
		const { moved, catalog, replaced } = setup(true);

		await expect(moveKb()).rejects.toThrow(t("catalog.error.registered-move"));
		expect(replaced).not.toHaveBeenCalled();
		expect(moved).not.toHaveBeenCalled();
		expect(catalog.updateProps).not.toHaveBeenCalled();
	});
});
