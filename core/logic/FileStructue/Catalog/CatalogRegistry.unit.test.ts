import Path from "@core/FileProvider/Path/Path";
import CatalogRegistry from "@core/FileStructue/Catalog/CatalogRegistry";

describe("CatalogRegistry", () => {
	test.each(["", ".", "./", "..", "../outside", "a/../b", "/abs/folder", "C:/abs", "a//b"])(
		"refuses '%s' as a catalog folder",
		(folder) => {
			expect(() => new CatalogRegistry().register({ path: new Path(folder), name: "kit" })).toThrow(
				"is not a folder inside the workspace",
			);
		},
	);

	test("keeps a folder relative, without ./ or a trailing slash", () => {
		const registry = new CatalogRegistry();

		expect(registry.register({ path: new Path("./.workspace/tools/"), name: "kit" }).value).toBe(
			".workspace/tools",
		);
		expect(registry.resolve(new Path(".workspace/tools"))?.name).toBe("kit");
		expect(registry.resolve(new Path(".workspace/tools:master"))?.name).toBe("kit:master");
		expect(registry.nameAt(new Path(".Workspace/TOOLS"))).toBe("kit");
	});

	test("refuses one name at two folders", () => {
		const registry = new CatalogRegistry();
		registry.register({ path: new Path("a"), name: "kit" });

		expect(() => registry.register({ path: new Path("b"), name: "kit" })).toThrow("'kit' is registered at 'a'");
	});
});
