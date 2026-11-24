import Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import { resolveHealthcheckTargets } from "@ext/healthcheck/logic/healthcheckTargets";

const article = (name: string) => ({ name, hasContent: () => true });
const items = { "cat/a.md": article("a"), "cat/b/_index.md": article("b"), "cat/img.png": { name: "img" } };
const catalog = {
	basePath: new Path("cat"),
	findItemByItemPath: (path: Path) => items[path.value] ?? null,
} as unknown as Catalog;

test("resolves file paths inside the catalog to articles, keeping the requested path", () => {
	const targets = resolveHealthcheckTargets(catalog, ["a.md", "b/_index.md"]);
	expect(targets.map((t) => [t.filePath, (t.item as unknown as { name: string }).name])).toEqual([
		["a.md", "a"],
		["b/_index.md", "b"],
	]);
});

test("skips deleted, unknown and non-article paths, and an article sent twice", () => {
	const targets = resolveHealthcheckTargets(catalog, ["a.md", "gone.md", "img.png", "a.md", 5]);
	expect(targets.map((t) => t.filePath)).toEqual(["a.md"]);
});

test("a body without a file list checks nothing", () => {
	expect(resolveHealthcheckTargets(catalog, "a.md")).toEqual([]);
});
