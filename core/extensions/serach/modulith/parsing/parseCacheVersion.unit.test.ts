import { initBackendModules } from "@app/resolveModule/backend";
import { stableJson } from "@core/ContentCache/Dependency";
import Path from "@core/FileProvider/Path/Path";
import type { Content } from "@core/FileStructue/Article/Article";
import { leadingHeader } from "@core/FileStructue/Article/leadingHeader";
import LinkResourceManager from "@core/Link/LinkResourceManager";
import { lastingLinksOfParse } from "@core/Resource/ArticleRelations";
import DbDiagram from "@core-ui/DbDiagram";
import { fixtureParserContext } from "@ext/git/core/Diff/logic/test/utils/fixtureParserContext";
import { ContentLanguage } from "@ext/localization/core/model/Language";
import Parser from "@ext/markdown/core/Parser/Parser";
import { PARSE_CACHE_VERSION } from "@ext/serach/modulith/parseCacheVersion";
import { extractTextsSvg } from "@ext/serach/modulith/parsing/extractTextsSvg";
import SearchArticleContentParser from "@ext/serach/modulith/parsing/SearchArticleContentParser";
import type { TableWithRefs } from "@ext/tableDB/table";
import type { JSONContent } from "@tiptap/core";
import { existsSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";

// The diagram service is not reachable from a test: it answers with the definition's lines as the drawing's texts.
jest.mock("@ext/serach/modulith/parsing/plantUmlToSvg", () => ({
	plantUmlToSvg: async (definition: string) =>
		`<svg>${definition
			.split("\n")
			.filter((line) => line && !line.startsWith("@"))
			.map((line) => `<text>${line}</text>`)
			.join("")}</svg>`,
}));

const DIR = join(__dirname, "test", "parseCacheVersion");
const SNAPSHOT = join(DIR, "snapshot.json");
const HERE = "core/extensions/serach/modulith/parsing";
// The lint gate formats JSON its own way: the retake ends with it, or CI fails on the snapshot.
const RETAKE =
	`UPDATE_PARSE_CACHE_SNAPSHOT=1 bun run test ${HERE}/parseCacheVersion.unit.test.ts` +
	` && bunx biome format --write ${HERE}/test/parseCacheVersion/snapshot.json`;

/**
 * What a parse of the fixture article puts into the parse cache: the search items, as their hash sees them, and the
 * links `ArticleRelations` reads back from the cache for backlinks and link rewrites on a move.
 */
const parseForSearch = async (): Promise<unknown> => {
	const parser = new Parser();
	const context = fixtureParserContext(DIR, parser);
	const linkManager = new LinkResourceManager(null, new Path(""), new Path(""));
	context.getLinkManager = () => linkManager;
	const table = JSON.parse(readFileSync(join(DIR, "orders.table.json"), "utf8")) as TableWithRefs;
	context.getTablesManager = () =>
		({
			getTableWithRefs: async () => table,
			getTables: async () => [table],
			readDiagram: async () => ({ schema: "./tables.yaml", tables: [{ name: "orders" }] }),
		}) as never;
	const tree = (name: string) =>
		parser.editParse(readFileSync(join(DIR, name), "utf8"), context) as Promise<JSONContent>;
	const article = await tree("article.md");
	const resources: string[] = [];
	const items = await new SearchArticleContentParser({
		articleId: "fixtures#article",
		title: "Причал",
		items: article.content,
		getFragmentItems: async ({ id }) => ({
			items: (await tree(`${id}.md`)).content,
			owner: context.getCatalog(),
			path: `${id}.md`,
		}),
		getPropertyValue: (id) => (id === "status" ? "Свободен, ждёт буксир" : undefined),
		getLinkId: (file: Path) => {
			resources.push(file.nameWithExtension);
			return `fixtures#${file.nameWithExtension}`;
		},
		readResource: async (src) => {
			const file = join(DIR, new Path(src).nameWithExtension);
			return existsSync(file) ? readFileSync(file, "utf8") : undefined;
		},
		getDrawioTexts: async (src) => extractTextsSvg(readFileSync(join(DIR, src), "utf8")),
		getDbDiagramTexts: async (src, tags, primary) => {
			const diagram = new DbDiagram(context.getTablesManager(), null);
			const ref = { path: new Path(src), storageId: "fixtures" };
			await diagram.addDiagram(ref as never, tags, "default", new Path(""), primary || undefined);
			return extractTextsSvg(diagram.getSvg());
		},
		getDiagramRendererServerUrl: async () => "http://renderer.test",
		lang: ContentLanguage.ru,
	}).parse();
	const content = { tree: article, parsedContext: context } as Content;
	const links = lastingLinksOfParse(content);
	const title = leadingHeader(content);
	return JSON.parse(stableJson({ ...items, ids: [...items.ids], links, resources, title }));
};

beforeAll(async () => {
	await initBackendModules();
});

/**
 * A production build reads the parse caches its predecessors wrote while `PARSE_CACHE_VERSION` holds. A change to
 * what the parse gives, with the version kept, leaves the search answering with the old text after the release.
 */
test("the search parse of every kind of block is the one PARSE_CACHE_VERSION was taken at", async () => {
	const parsed = await parseForSearch();
	if (process.env.UPDATE_PARSE_CACHE_SNAPSHOT) {
		writeFileSync(SNAPSHOT, `${JSON.stringify({ version: PARSE_CACHE_VERSION, items: parsed }, null, "\t")}\n`);
		return;
	}
	const snapshot = JSON.parse(readFileSync(SNAPSHOT, "utf8")) as { version: string; items: unknown };

	if (snapshot.version !== PARSE_CACHE_VERSION)
		throw new Error(`PARSE_CACHE_VERSION is ${PARSE_CACHE_VERSION} now: retake the snapshot with ${RETAKE}`);
	if (stableJson(parsed) !== stableJson(snapshot.items))
		throw new Error(
			`The search parse changed while PARSE_CACHE_VERSION stayed ${PARSE_CACHE_VERSION}: released builds would ` +
				"keep the text of the old parse in their caches. Bump PARSE_CACHE_VERSION " +
				`(core/extensions/serach/modulith/parseCacheVersion.ts), then retake the snapshot with ${RETAKE}`,
		);
});
