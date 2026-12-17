import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const ROOT = resolve(__dirname, "../../../../../..");
const SOURCES = ["core", "app", "apps"];
const SKIPPED_DIRS = new Set(["node_modules", "dist", "build", "target", ".git"]);

/** The parser itself: Markdoc, its tokens and the conversion of its output to JSONContent. */
const PARSER_DIRS = [
	"core/extensions/markdown/core/Parser/",
	"core/extensions/markdown/core/edit/logic/",
	"core/extensions/markdown/core/render/logic/Markdoc/",
	"core/extensions/markdown/core/render/logic/getRenderElements/",
];

const MARKDOC_IMPORT = /import\s+(?:type\s+)?([^;]*?)\s+from\s+"[^"]*render\/logic\/Markdoc(?:\/[^"]*)?"/g;
const TREE_NAMES = /\b(Tag|RenderableTreeNodes?|renderers)\b/;
const SCHEMA_IMPORT = /\bSchema\b/;
const MARKDOC_TAG_LITERAL = /\$\$mdtype"?\s*(?::|===?)\s*"Tag"/;

const sourceFiles = (dir: string): string[] =>
	readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		if (SKIPPED_DIRS.has(entry.name)) return [];
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return sourceFiles(path);
		return /\.tsx?$/.test(entry.name) ? [path] : [];
	});

const treeImportsOf = (source: string) =>
	[...source.matchAll(MARKDOC_IMPORT)].map((match) => match[1]).filter((names) => TREE_NAMES.test(names));

describe("The Markdoc tree stays inside the parser", () => {
	test("nothing outside it imports Tag, RenderableTreeNode or the Markdoc renderers, or builds a Tag by hand", () => {
		const offenders = SOURCES.flatMap((dir) => sourceFiles(join(ROOT, dir)))
			.map((path) => ({ path: relative(ROOT, path), source: readFileSync(path, "utf-8") }))
			.filter(({ path }) => !PARSER_DIRS.some((dir) => path.startsWith(dir)))
			.filter(({ source }) => {
				const imports = [...source.matchAll(MARKDOC_IMPORT)].map((match) => match[1]);
				const isElementSchema = imports.some((names) => SCHEMA_IMPORT.test(names));
				if (isElementSchema) return false;
				return treeImportsOf(source).length > 0 || MARKDOC_TAG_LITERAL.test(source);
			})
			.map(({ path }) => path);

		expect(offenders).toEqual([]);
	});
});
