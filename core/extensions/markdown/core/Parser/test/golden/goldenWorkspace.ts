import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

const EXTERNAL_CATALOG = "golden-external";

const SKIPPED_FIXTURES = new Set(["data", "gitCatalog"]);

const externalCorpus = () => {
	const corpus = process.env.GOLDEN_CORPUS && resolve(process.env.GOLDEN_CORPUS);
	const golden = process.env.GOLDEN_OUT && resolve(process.env.GOLDEN_OUT);
	if (corpus && !golden) throw new Error("GOLDEN_CORPUS needs GOLDEN_OUT: the directory for its golden files");
	return corpus ? { corpus, golden } : null;
};

const REPO_GOLDEN = join(__dirname, "__golden__");
export const FIXTURE_DOCS = resolve(__dirname, "../../../../../../../app/test/docs");

const fixtureCatalogs = () =>
	readdirSync(FIXTURE_DOCS, { withFileTypes: true })
		.filter((entry) => entry.isDirectory() && !entry.name.startsWith(".") && !SKIPPED_FIXTURES.has(entry.name))
		.map((entry) => entry.name);

export const goldenCatalogNames = () => [
	"golden-corpus",
	"golden-testdata",
	...fixtureCatalogs(),
	...(externalCorpus() ? [EXTERNAL_CATALOG] : []),
];

const goldenDirOf = (catalogName: string) =>
	catalogName === EXTERNAL_CATALOG ? externalCorpus().golden : join(REPO_GOLDEN, catalogName);

const copyCatalog = (root: string, from: string, name: string) =>
	cpSync(from, join(root, name), { recursive: true, filter: (path) => basename(path) !== ".git" });

const writeTestDataCatalog = (root: string) => {
	const dir = join(root, "golden-testdata");
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, ".doc-root.yaml"), "title: Golden test data\n");
	const testData = JSON.parse(readFileSync(join(__dirname, "../MarkdownTestData.json"), "utf-8"));
	for (const [key, samples] of Object.entries(testData)) {
		const body = (samples as { text: { xml: string } }[]).map((sample) => sample.text.xml).join("\n\n");
		writeFileSync(join(dir, `${key.toLowerCase()}.md`), `---\ntitle: ${key}\n---\n\n${body}\n`);
	}
};

export const buildGoldenWorkspace = (root: string) => {
	copyCatalog(root, join(__dirname, "corpus"), "golden-corpus");
	writeTestDataCatalog(root);
	for (const name of fixtureCatalogs()) copyCatalog(root, join(FIXTURE_DOCS, name), name);
	const external = externalCorpus();
	if (external) copyCatalog(root, external.corpus, EXTERNAL_CATALOG);
};

export const compareWithGolden = (
	catalogName: string,
	articlePath: string,
	outputs: Record<string, string>,
	actualRoot: string,
) => {
	const mismatches: string[] = [];
	for (const [file, actual] of Object.entries(outputs)) {
		const goldenPath = join(goldenDirOf(catalogName), articlePath, file);
		if (process.env.GOLDEN_UPDATE === "true") {
			mkdirSync(dirname(goldenPath), { recursive: true });
			writeFileSync(goldenPath, actual);
			continue;
		}
		const expected = existsSync(goldenPath) ? readFileSync(goldenPath, "utf-8") : null;
		if (expected === actual) continue;
		const actualPath = join(actualRoot, catalogName, articlePath, file);
		mkdirSync(dirname(actualPath), { recursive: true });
		writeFileSync(actualPath, actual);
		mismatches.push(expected === null ? `${goldenPath} (missing)` : `${goldenPath}\n  actual: ${actualPath}`);
	}
	return mismatches;
};
