import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Path from "@core/FileProvider/Path/Path";
import { MODULITH_BASE, SEARCH_DATA_BASE } from "./consts";
import { removeOldSearchFolder, searchDataBase } from "./createModulithService";

describe("The search folder in the app's data", () => {
	let data: string;

	beforeEach(() => {
		data = mkdtempSync(join(tmpdir(), "gx-search-folder-"));
	});

	afterEach(() => {
		rmSync(data, { recursive: true, force: true });
	});

	test("is the new one", () => {
		expect(searchDataBase(false)).toBe(SEARCH_DATA_BASE);
	});

	test("is the one its builder wrote for a static site", () => {
		expect(searchDataBase(true)).toBe(MODULITH_BASE);
	});

	test("of an older version goes away", async () => {
		mkdirSync(join(data, MODULITH_BASE.value, "cache"), { recursive: true });
		writeFileSync(join(data, MODULITH_BASE.value, "cache", "index"), "old index");

		await (await removeOldSearchFolder(new Path(data)))?.deleted;

		expect(existsSync(join(data, MODULITH_BASE.value))).toBe(false);
	});

	test("of an older version that is not there leaves nothing going on in the background", async () => {
		await expect(removeOldSearchFolder(new Path(data))).resolves.toBeUndefined();
	});
});
