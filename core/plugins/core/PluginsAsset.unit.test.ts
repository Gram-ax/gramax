import type FileProvider from "@core/FileProvider/model/FileProvider";
import type Path from "@core/FileProvider/Path/Path";
import { PluginsAsset } from "./PluginsAsset";

describe("PluginsAsset", () => {
	test("lists only plugin directories", async () => {
		const fp = {
			exists: async () => true,
			readdir: async () => [".DS_Store", "branch-checkout-guard"],
			isFolder: async (path: Path) => path.value.endsWith("branch-checkout-guard"),
		} as unknown as FileProvider;

		await expect(new PluginsAsset(fp).listIds()).resolves.toEqual(["branch-checkout-guard"]);
	});

	test("reads a plugin stored with the legacy _metadata.json", async () => {
		const files: Record<string, string> = {
			"plugins/tracker/_metadata.json": JSON.stringify({ id: "tracker", name: "Tracker" }),
			"plugins/tracker/tracker.js": "window.tracker = true;",
		};
		const fp = {
			exists: async (path: Path) => path.value === "plugins/tracker" || path.value in files,
			readdir: async () => ["_metadata.json", "tracker.js"],
			read: async (path: Path) => files[path.value],
		} as unknown as FileProvider;

		await expect(new PluginsAsset(fp).get("tracker")).resolves.toMatchObject({
			metadata: { id: "tracker", name: "Tracker", disabled: false },
			script: "window.tracker = true;",
		});
	});
});
