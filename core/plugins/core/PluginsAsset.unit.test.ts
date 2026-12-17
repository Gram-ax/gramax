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

	test("excludes hidden plugins before inspecting directories and reports other unreadable entries", async () => {
		const isFolder = jest.fn(async (_path: Path) => {
			throw new Error("Cannot inspect directory");
		});
		const fp = {
			exists: async () => true,
			readdir: async () => ["hidden", "unreadable"],
			isFolder,
		} as unknown as FileProvider;

		await expect(new PluginsAsset(fp).getAll(["hidden"])).resolves.toEqual({ plugins: [], errors: ["unreadable"] });
		expect(isFolder.mock.calls.map(([path]) => path.value)).toEqual(["plugins/unreadable"]);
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

	test("a complete GES write recovers a plugin whose directory could not be inspected", async () => {
		const statError = new Error("cannot inspect directory");
		const writeError = new Error("cannot write script");
		const fp = {
			exists: async () => true,
			readdir: async () => ["revoked", "restored", "unwritable"],
			isFolder: async () => {
				throw statError;
			},
			createRootPathIfNeed: async () => {},
			write: async (path: Path) => {
				if (path.value === "plugins/unwritable/unwritable.js") throw writeError;
			},
		} as unknown as FileProvider;
		const plugins = ["restored", "unwritable"].map((id) => ({
			metadata: { id, name: id, version: "1.0.0", entryPoint: `${id}.js`, disabled: false },
			script: `// ${id}`,
		}));

		await expect(new PluginsAsset(fp).sync(plugins)).rejects.toMatchObject({
			pluginIds: ["revoked", "unwritable"],
			errors: [statError, writeError],
		});
	});

	test("attempts every deletion and write before reporting storage failures", async () => {
		const deleteError = new Error("failed to delete plugin");
		const writeError = new Error("failed to write plugin");
		const remove = jest.fn(async (path: Path) => {
			if (path.value === "plugins/obsolete-broken") throw deleteError;
		});
		const write = jest.fn(async (path: Path) => {
			if (path.value.startsWith("plugins/broken-")) throw writeError;
		});
		const fp = {
			exists: async () => true,
			readdir: async () => ["obsolete-broken", "obsolete-good"],
			isFolder: async () => true,
			createRootPathIfNeed: async () => {},
			delete: remove,
			write,
		} as unknown as FileProvider;
		const pluginIds = Array.from({ length: 5 }, (_, index) => `broken-${index}`);
		const plugins = [...pluginIds, "good"].map((id) => ({
			metadata: { id, name: id, version: "1.0.0", entryPoint: `${id}.js`, disabled: false },
			script: `// ${id}`,
		}));

		await expect(new PluginsAsset(fp).sync(plugins)).rejects.toMatchObject({
			errors: [deleteError, ...pluginIds.map(() => writeError)],
		});
		expect(remove.mock.calls.map(([path]) => path.value)).toEqual([
			"plugins/obsolete-broken",
			"plugins/obsolete-good",
		]);
		expect(write.mock.calls.map(([path]) => path.value)).toContain("plugins/good/good.js");
	});
});
