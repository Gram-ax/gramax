import Path from "@core/FileProvider/Path/Path";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import startClone from "./startClone";

describe("storage/startClone navigation", () => {
	const entries = new Map<string, { name: string; props: { isCloning?: boolean; redirectOnClone?: string } }>();
	const previousApp = Reflect.get(startClone, "_app");
	beforeEach(() => {
		entries.clear();
		const workspace = {
			path: () => "/test",
			getAllCatalogs: () => entries,
			getBaseCatalog: async (name: string) => entries.get(name),
			cloneFolderError: () => undefined,
			addCatalogEntry: (entry) => entries.set(entry.name, entry),
			getFileStructure: () => ({
				getCatalogEntryByPath: async (path: Path, _load: boolean, props) => ({ name: path.value, props }),
			}),
		};
		Reflect.set(startClone, "_app", {
			wm: { currentOrDefault: async () => workspace },
			rp: { findGoingClone: () => null, clone: jest.fn() },
			settings: { resolveServices: () => undefined },
		});
	});
	afterEach(() => Reflect.set(startClone, "_app", previousApp));

	const clone = (name: string, redirectOnClone?: string) =>
		startClone.do({
			ctx: null,
			path: new Path(name),
			data: { group: "team", name } as GitStorageData,
			redirectOnClone,
		});

	test("background clones do not erase a return address assigned to the first catalog", async () => {
		const target = "/team/first/main/-/article?mode=markdown#section";
		await clone("first", target);
		await clone("second");
		await clone("third");
		expect(entries.get("first").props.redirectOnClone).toBe(target);
		expect(entries.get("second").props.redirectOnClone).toBeUndefined();
	});

	test("a new explicit destination supersedes the previous user-selected destination", async () => {
		await clone("first", "/first");
		await clone("second", "/second");
		expect(entries.get("first").props.redirectOnClone).toBeUndefined();
		expect(entries.get("second").props.redirectOnClone).toBe("/second");
	});

	test("joining a running clone updates its destination without starting another clone", async () => {
		await clone("first", "/old");
		const app = Reflect.get(startClone, "_app");
		app.rp.findGoingClone = () => true;
		await clone("first", "/new");
		expect(entries.get("first").props.redirectOnClone).toBe("/new");
		expect(app.rp.clone).toHaveBeenCalledTimes(1);
	});
});
