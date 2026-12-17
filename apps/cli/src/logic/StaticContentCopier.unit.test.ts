import type Application from "@app/types/Application";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import ResourceManager from "@core/Resource/ResourceManager";
import type { JSONContent } from "@tiptap/core";
import StaticContentCopier, { type StaticFileProvider, type StaticVideoFiles } from "./StaticContentCopier";

// «й» as «и» + U+0306 (NFD) and as one code point (NFC)
const DECOMPOSED = "й.docx";
const COMPOSED = "й.docx";

const CATALOG = "catalog";

const workspaceOf = (stored: Map<string, Buffer>) =>
	({
		exists: async (path: Path) => stored.has(path.value),
		readAsBinary: async (path: Path) => stored.get(path.value),
	}) as unknown as FileProvider;

const articleAt = (path: string, tree: JSONContent, resourceManager: ResourceManager) =>
	({
		ref: { path: new Path(path) },
		parsedContent: {
			read: async () => ({ tree, parsedContext: { getResourceManager: () => resourceManager } }),
		},
	}) as unknown as Article;

/** Copies a catalog under `docs` into the site `site` under `out`, and returns what the site got. */
const copySite = async (workspaceFp: FileProvider, articles: Article[], fragments: Article[] = []) => {
	const catalog = {
		name: CATALOG,
		basePath: new Path("docs"),
		getRootCategory: () => ({ folderPath: new Path("docs") }),
		getRootCategoryRef: () => ({ path: new Path("docs/.doc-root.yaml") }),
		getContentItems: () => articles,
		getItems: () => [],
		customProviders: {
			fragmentProvider: { getItems: async () => fragments },
			templateProvider: { getItems: async () => [] },
			iconProvider: { getIconsPaths: () => [] },
			commentProvider: { getFilePath: (article: Path) => new Path(`${article.value}.comments.yaml`) },
		},
	} as unknown as Catalog;
	const app = {
		wm: { current: () => ({ path: () => "/workspace", getFileProvider: () => workspaceFp }) },
		contextFactory: { fromWeb: async () => ({}) },
		sitePresenterFactory: { fromContext: () => ({ parseAllItems: async () => {} }) },
	} as unknown as Application;
	const written = new Map<string, unknown>();
	const site = {
		write: async (path: Path, data: unknown) => void written.set(path.value, data),
	} as unknown as StaticFileProvider;

	await new StaticContentCopier(site, app, {} as StaticVideoFiles).copyCatalog(catalog, new Path("out"), "site");
	return written;
};

describe("StaticContentCopier resources", () => {
	test("copies a resource stored in the other Unicode form under the name its link spells", async () => {
		// a byte-exact file system, as the build's Linux disk is: the link is decomposed, the file composed
		const content = Buffer.from("docx");
		const workspaceFp = workspaceOf(new Map([[`docs/${COMPOSED}`, content]]));
		const resourceManager = new ResourceManager(workspaceFp, new Path("docs"));
		resourceManager.set(new Path(`./${DECOMPOSED}`));

		const written = await copySite(workspaceFp, [articleAt("docs/article.md", { type: "doc" }, resourceManager)]);

		expect(written.get(`out/site/${DECOMPOSED}`)).toEqual(content);
	});
});

describe("StaticContentCopier fragments", () => {
	const FRAGMENTS = "docs/.gramax/fragments";

	test("copies only the catalog fragments the articles show, nested ones and their images too", async () => {
		const workspaceFp = workspaceOf(
			new Map(
				["shown.md", "nested.md", "nested.png", "unused.md", "unused.png"].map((name) => [
					`${FRAGMENTS}/${name}`,
					Buffer.from(name),
				]),
			),
		);
		const resourcesOf = (image?: string) => {
			const resourceManager = new ResourceManager(workspaceFp, new Path(FRAGMENTS));
			if (image) resourceManager.set(new Path(`./${image}`));
			return resourceManager;
		};
		// as the parser leaves them: the block keeps the fragment's id and owner, not its path
		const fragmentBlock = (id: string, content: JSONContent[] = [], scope = { type: null, owner: CATALOG }) => ({
			type: "fragment",
			attrs: { id, ...scope, content },
		});
		const article = articleAt(
			"docs/article.md",
			{
				type: "doc",
				content: [
					fragmentBlock("shown", [fragmentBlock("nested")]),
					fragmentBlock("unused", [], { type: "workspace", owner: "tools" }),
				],
			},
			resourcesOf(),
		);
		const fragments = [
			articleAt(`${FRAGMENTS}/shown.md`, { type: "doc" }, resourcesOf()),
			articleAt(`${FRAGMENTS}/nested.md`, { type: "doc" }, resourcesOf("nested.png")),
			articleAt(`${FRAGMENTS}/unused.md`, { type: "doc" }, resourcesOf("unused.png")),
		];

		const written = await copySite(workspaceFp, [article], fragments);

		expect([...written.keys()].filter((path) => path.includes(".gramax")).sort()).toEqual([
			"out/site/.gramax/fragments/nested.md",
			"out/site/.gramax/fragments/nested.png",
			"out/site/.gramax/fragments/shown.md",
		]);
	});
});
