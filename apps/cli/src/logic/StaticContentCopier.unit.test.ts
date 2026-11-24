import type Application from "@app/types/Application";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import ResourceManager from "@core/Resource/ResourceManager";
import StaticContentCopier, { type StaticFileProvider, type StaticVideoFiles } from "./StaticContentCopier";

// «й» as «и» + U+0306 (NFD) and as one code point (NFC)
const DECOMPOSED = "й.docx";
const COMPOSED = "й.docx";

describe("StaticContentCopier resources", () => {
	test("copies a resource stored in the other Unicode form under the name its link spells", async () => {
		// a byte-exact file system, as the build's Linux disk is: the link is decomposed, the file composed
		const content = Buffer.from("docx");
		const stored = new Map([[`docs/${COMPOSED}`, content]]);
		const workspaceFp = {
			exists: async (path: Path) => stored.has(path.value),
			readAsBinary: async (path: Path) => stored.get(path.value),
		} as unknown as FileProvider;
		const resourceManager = new ResourceManager(workspaceFp, new Path("docs"));
		resourceManager.set(new Path(`./${DECOMPOSED}`));
		const article = {
			ref: { path: new Path("docs/article.md") },
			parsedContent: {
				read: async () => ({
					editTree: { type: "doc" },
					parsedContext: { getResourceManager: () => resourceManager },
				}),
			},
		} as unknown as Article;
		const catalog = {
			getRootCategory: () => ({ folderPath: new Path("docs") }),
			getRootCategoryRef: () => ({ path: new Path("docs/.doc-root.yaml") }),
			getContentItems: () => [article],
			getItems: () => [],
			customProviders: {
				fragmentProvider: { getItems: async () => [] },
				iconProvider: { getIconsPaths: () => [] },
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

		expect(written.get(`out/site/${DECOMPOSED}`)).toEqual(content);
	});
});
