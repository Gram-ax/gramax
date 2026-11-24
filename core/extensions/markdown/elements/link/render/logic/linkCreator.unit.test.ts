// biome-ignore-all lint/suspicious/noExplicitAny: accessing private method in tests
import type ParserContext from "@ext/markdown/core/Parser/ParserContext/ParserContext";
import { Workspace } from "@ext/workspace/Workspace";
import Path from "../../../../../../logic/FileProvider/Path/Path";
import linkCreater from "./linkCreator";

const catalogAt = (name: string, basePath: string, docs = basePath) => ({
	name,
	basePath: new Path(basePath),
	toCatalogRelativePath: (path: Path) => new Path(basePath).subDirectory(path),
	getRootCategoryRef: () => ({ path: new Path(docs).join(new Path(".doc-root.yaml")) }),
});

type FakeCatalog = ReturnType<typeof catalogAt>;

/** A workspace holding `catalogs`, looked up by the real `Workspace.getBaseCatalogByPath`. */
const workspaceOf = (...catalogs: FakeCatalog[]) => {
	// biome-ignore lint/style/useNamingConvention: the fields of Workspace the lookup reads
	const self = { _entries: new Map(catalogs.map((c) => [c.name, c])), _entriesByFolder: null };
	return { getBaseCatalogByPath: (path: Path) => Workspace.prototype.getBaseCatalogByPath.call(self, path) } as never;
};

const firstLevelCatalogs = ["id-catalog", "new-catalog-2", "root-catalog", "catalog", "other-catalog"];

/** First-level catalogs: each lies in the folder named after it, the article's one holds `docsPath`. */
const catalogNameOf = (href: string, articlePath: Path, docsPath: Path) => {
	const folder = docsPath.rootDirectory.value;
	const catalogs = firstLevelCatalogs.map((name) => catalogAt(name, name, name === folder ? docsPath.value : name));
	const current = catalogs.find((c) => c.name === folder);
	return linkCreater.getLinkedCatalogName(href, articlePath, current as never, workspaceOf(...catalogs));
};

describe("linkCreator", () => {
	describe("correctly returns catalog name", () => {
		describe("with docs folder", () => {
			test("different catalog via ./../../../", () => {
				const docsPath = new Path("id-catalog/docs");
				const articlePath = new Path("id-catalog/docs/folder/123.md");
				const href = "./../../../new-catalog-2/erqerqer";

				const result = catalogNameOf(href, articlePath, docsPath);

				expect(result).toBe("new-catalog-2");
			});

			test("different catalog via ./../../../../ from nested folder", () => {
				const docsPath = new Path("id-catalog/docs");
				const articlePath = new Path("id-catalog/docs/folder/456/_index.md");
				const href = "./../../../../new-catalog-2/erqerqer";

				const result = catalogNameOf(href, articlePath, docsPath);

				expect(result).toBe("new-catalog-2");
			});

			test("current catalog via ./", () => {
				const docsPath = new Path("id-catalog/docs");
				const articlePath = new Path("id-catalog/docs/folder/123.md");
				const href = "./456/_index";

				const result = catalogNameOf(href, articlePath, docsPath);

				expect(result).toBe("id-catalog");
			});

			test("current catalog via ./../../ to the same folder", () => {
				const docsPath = new Path("id-catalog/docs");
				const articlePath = new Path("id-catalog/docs/folder/456/rkwjtlweklte.md");
				const href = "./../123";

				const result = catalogNameOf(href, articlePath, docsPath);

				expect(result).toBe("id-catalog");
			});

			test("current catalog via ./_index", () => {
				const docsPath = new Path("id-catalog/docs");
				const articlePath = new Path("id-catalog/docs/folder/456/_index.md");
				const href = "./_index";

				const result = catalogNameOf(href, articlePath, docsPath);

				expect(result).toBe("id-catalog");
			});
		});

		describe("without docs folder", () => {
			test("different catalog via ./../", () => {
				const docsPath = new Path("id-catalog");
				const articlePath = new Path("id-catalog/123.md");
				const href = "./../new-catalog-2/erqerqer";

				const result = catalogNameOf(href, articlePath, docsPath);

				expect(result).toBe("new-catalog-2");
			});

			test("different catalog via ./../../", () => {
				const docsPath = new Path("id-catalog");
				const articlePath = new Path("id-catalog/456/_index.md");
				const href = "./../../new-catalog-2/erqerqer";
				const result = catalogNameOf(href, articlePath, docsPath);
				expect(result).toBe("new-catalog-2");
			});

			test("current catalog via ./", () => {
				const docsPath = new Path("id-catalog");
				const articlePath = new Path("id-catalog/123.md");
				const href = "./456/_index";

				const result = catalogNameOf(href, articlePath, docsPath);

				expect(result).toBe("id-catalog");
			});

			test("current catalog via ./../../ to the same folder", () => {
				const docsPath = new Path("id-catalog");
				const articlePath = new Path("id-catalog/456/rkwjtlweklte.md");
				const href = "./../123";

				const result = catalogNameOf(href, articlePath, docsPath);

				expect(result).toBe("id-catalog");
			});

			test("current catalog via ./_index", () => {
				const docsPath = new Path("id-catalog");
				const articlePath = new Path("id-catalog/456/_index.md");
				const href = "./_index";

				const result = catalogNameOf(href, articlePath, docsPath);

				expect(result).toBe("id-catalog");
			});

			test("catalog name when articlePath is in .gramax directory", () => {
				const docsPath = new Path("root-catalog/docs");
				const articlePath = new Path("root-catalog/.gramax/fragments/article.md");
				const href = "./../../../other-catalog/some-file";

				const result = catalogNameOf(href, articlePath, docsPath);

				expect(result).toBe("other-catalog");
			});
		});

		describe("with .gramax directory context", () => {
			test("different catalog from .gramax context", () => {
				const docsPath = new Path("catalog/docs");
				const articlePath = new Path("catalog/.gramax/fragments/article.md");
				const href = "./../../../other-catalog/docs/file";

				const result = catalogNameOf(href, articlePath, docsPath);

				expect(result).toBe("other-catalog");
			});

			test("same catalog from .gramax context via relative path", () => {
				const docsPath = new Path("catalog/docs");
				const articlePath = new Path("catalog/.gramax/fragments/article.md");
				const href = "./../folder2/file";

				const result = catalogNameOf(href, articlePath, docsPath);

				expect(result).toBe("catalog");
			});
		});
	});

	describe("catalog below the workspace root", () => {
		const tools = catalogAt("shared-kit", ".workspace/tools");
		const docs = catalogAt("docs", "docs");
		const workspace = workspaceOf(tools, docs);
		const linkedFrom = (catalog: FakeCatalog, articlePath: string, href: string) =>
			linkCreater.getLinkedCatalogName(href, new Path(articlePath), catalog as never, workspace);

		test("link inside the catalog stays in it", () => {
			expect(linkedFrom(tools, ".workspace/tools/fragments/a.md", "./b")).toBe("shared-kit");
		});

		test("link out of the catalog resolves by the folder it points into", () => {
			expect(linkedFrom(tools, ".workspace/tools/fragments/a.md", "./../../../docs/page")).toBe("docs");
			expect(linkedFrom(docs, "docs/guide/a.md", "./../../.workspace/tools/fragments/x")).toBe("shared-kit");
		});

		test("link to a folder no catalog holds resolves to nothing", () => {
			expect(linkedFrom(tools, ".workspace/tools/fragments/a.md", "./../../other/x")).toBeUndefined();
		});

		test(".gramax of the catalog resolves from the catalog folder", () => {
			const articlePath = new Path(".workspace/tools/.gramax/fragments/f.md");
			const catalogPath = new Path(".workspace/tools");
			const docsPath = new Path(".workspace/tools/docs");

			expect((linkCreater as any)._getArticleProviderRootPath(articlePath, catalogPath, docsPath)).toEqual(
				catalogPath,
			);
			expect(linkCreater.getHrefPath("./../../docs/x", articlePath, catalogPath, docsPath).value).toBe(
				".workspace/tools/docs/x",
			);
		});
	});

	describe("correctly returns path to article", () => {
		const mainPath = new Path("/bi/3.Subsystems Architecture/eCompass_Export");

		describe("with docs folder", () => {
			const rootPath = new Path("kc-docs/docs");

			test("via single dot", () => {
				const href = "./article.md";

				const result = linkCreater.getLinkPath(rootPath, mainPath, href);

				expect(result).toEqual(
					new Path("kc-docs/docs/bi/3.Subsystems Architecture/eCompass_Export/article.md"),
				);
			});

			test("via two dots with dot", () => {
				const href = "./../../6.DWH/eCompass_Export/Products/_index.md";

				const result = linkCreater.getLinkPath(rootPath, mainPath, href);

				expect(result).toEqual(new Path("kc-docs/docs/bi/6.DWH/eCompass_Export/Products/_index.md"));
			});

			test("via two dots without dot", () => {
				const href = "../../6.DWH/eCompass_Export/Products/_index.md";

				const result = linkCreater.getLinkPath(rootPath, mainPath, href);

				expect(result).toEqual(new Path("kc-docs/docs/bi/6.DWH/eCompass_Export/Products/_index.md"));
			});

			test("via three dots", () => {
				const rootPath = new Path("kc-docs/docs");
				const mainPath = new Path("/bi/3.Subsystems Architecture/eCompass_Export");
				const href = ".../bi/6.DWH/eCompass_Export/Products/_index.md";

				const result = linkCreater.getLinkPath(rootPath, mainPath, href);

				expect(result).toEqual(new Path("kc-docs/docs/bi/6.DWH/eCompass_Export/Products/_index.md"));
			});

			test("via three dots with mainPath = '/new'", () => {
				const rootPath = new Path("kc-docs/docs");
				const mainPath = new Path("/new");
				const href = ".../bi/6.DWH/eCompass_Export/Products/_index.md";

				const result = linkCreater.getLinkPath(rootPath, mainPath, href);

				expect(result).toEqual(new Path("kc-docs/docs/bi/6.DWH/eCompass_Export/Products/_index.md"));
			});
		});

		describe("without docs folder", () => {
			const rootPath = new Path("kc-docs");

			test("via single dot", () => {
				const href = "./article.md";

				const result = linkCreater.getLinkPath(rootPath, mainPath, href);

				expect(result).toEqual(new Path("kc-docs/bi/3.Subsystems Architecture/eCompass_Export/article.md"));
			});

			test("via two dots with dot", () => {
				const href = "./../../6.DWH/eCompass_Export/Products/_index.md";

				const result = linkCreater.getLinkPath(rootPath, mainPath, href);

				expect(result).toEqual(new Path("kc-docs/bi/6.DWH/eCompass_Export/Products/_index.md"));
			});

			test("via two dots without dot", () => {
				const href = "../../6.DWH/eCompass_Export/Products/_index.md";

				const result = linkCreater.getLinkPath(rootPath, mainPath, href);

				expect(result).toEqual(new Path("kc-docs/bi/6.DWH/eCompass_Export/Products/_index.md"));
			});

			test("via three dots", () => {
				const href = ".../bi/6.DWH/eCompass_Export/Products/_index.md";

				const result = linkCreater.getLinkPath(rootPath, mainPath, href);

				expect(result).toEqual(new Path("kc-docs/bi/6.DWH/eCompass_Export/Products/_index.md"));
			});
		});
	});

	describe("correctly resolves href path", () => {
		test("returns article link when href points to a same-extension file", async () => {
			const articlePath = new Path("catalog/docs/parantCategory/article.md");
			const parantCategoryRefPath = new Path("catalog/docs/parantCategory/_index.md");
			const parantCategoryReadOnlyPathname = "catalog/docs/parantCategory";

			const path = articlePath.getRelativePath(parantCategoryRefPath);
			expect(path.value).toEqual("./_index.md");

			const catalog = {
				name: "catalog",
				basePath: new Path("catalog"),
				toCatalogRelativePath: (path: Path) => new Path("catalog").subDirectory(path),
				getRootCategoryRef: () => ({ path: new Path("catalog/docs/_index.md") }),
				findItemByItemPath: (hrefPath: Path) => {
					expect(hrefPath.value).toEqual(parantCategoryRefPath.value);
					return { ref: { path: hrefPath } };
				},
				getPathname: async (item: { ref: { path: Path } }) => {
					expect(item.ref.path.value).toEqual(parantCategoryRefPath.value);
					return parantCategoryReadOnlyPathname;
				},
			};
			const context = {
				getCatalog: () => catalog,
				getArticle: () => ({ ref: { path: articlePath } }),
				getBasePath: () => ({ value: "" }),
			};

			const result = await linkCreater.getLink(path.value, context as unknown as ParserContext);

			expect(result.isFile).toBeFalsy();
			expect(result.resourcePath.value).toEqual(path.value);
			expect(result.hash).toBeFalsy();
			expect(result.href).toEqual(parantCategoryReadOnlyPathname);
		});

		describe("next to an article", () => {
			const articlePath = new Path("catalog/docs/folder/article.md");
			const context = {
				getCatalog: () => ({
					name: "catalog",
					toCatalogRelativePath: (path: Path) => new Path("catalog").subDirectory(path),
					getRootCategoryRef: () => ({ path: new Path("catalog/docs/_index.md") }),
					findItemByItemPath: (hrefPath: Path) =>
						hrefPath.value === articlePath.value ? { ref: { path: hrefPath } } : null,
					getPathname: async () => "catalog/folder/article",
				}),
				getArticle: () => ({ ref: { path: articlePath } }),
				getBasePath: () => ({ value: "" }),
			} as unknown as ParserContext;

			test("a link that names no file points to the article itself", async () => {
				const result = await linkCreater.getLink("./#heading", context);

				expect(result.resourcePath.value).toEqual("./article.md");
				expect(result.hash).toEqual("#heading");
				expect(result.href).toEqual("catalog/folder/article");
			});

			test("a link to a missing neighbour stays as written", async () => {
				const result = await linkCreater.getLink("./missing#heading", context);

				expect(result.resourcePath.value).toEqual("./missing");
				expect(result.hash).toEqual("#heading");
				expect(result.href).toEqual("./missing");
			});
		});

		describe("extensionless target that is not an article or a category", () => {
			const articlePath = new Path("catalog/docs/folder/article.md");

			const createContext = (entries: Record<string, "file" | "dir">) => {
				const catalog = {
					name: "catalog",
					basePath: new Path("catalog"),
					toCatalogRelativePath: (path: Path) => new Path("catalog").subDirectory(path),
					getRootCategoryRef: () => ({ path: new Path("catalog/docs/_index.md") }),
					// No article/index matches the target.
					findItemByItemPath: (): null => null,
				};
				const fp = {
					exists: async (path: Path) => path.value in entries,
					isFolder: async (path: Path) => entries[path.value] === "dir",
				};
				return {
					getCatalog: () => catalog,
					getArticle: () => ({ ref: { path: articlePath } }),
					getBasePath: () => ({ value: "" }),
					fp,
				} as unknown as ParserContext;
			};

			test("returns a file link when href points to an existing extensionless file (gh#675)", async () => {
				const context = createContext({ "catalog/docs/folder/LICENSE": "file" });

				const result = await linkCreater.getLink("./LICENSE", context);

				expect(result.isFile).toBe(true);
				expect(result.resourcePath.value).toEqual("./LICENSE");
			});

			test.each([
				["./attachments", "catalog/docs/folder/attachments"],
				["../assets", "catalog/docs/assets"],
			])("does not return a file link when href %s points to a folder", async (href, absolutePath) => {
				const context = createContext({ [absolutePath]: "dir" });

				const result = await linkCreater.getLink(href, context);

				expect(result.isFile).toBeFalsy();
			});

			test("does not return a file link when href points to a missing target", async () => {
				const context = createContext({});

				const result = await linkCreater.getLink("./missing", context);

				expect(result.isFile).toBeFalsy();
			});
		});
	});

	describe("correctly returns root path", () => {
		test("returns docsPath when articlePath is within docsPath", () => {
			const docsPath = new Path("catalog/docs");
			const articlePath = new Path("catalog/docs/folder/article.md");

			const result = (linkCreater as any)._getArticleProviderRootPath(
				articlePath,
				docsPath.rootDirectory,
				docsPath,
			);

			expect(result).toEqual(docsPath);
		});

		test("returns rootDirectory when articlePath is within .gramax directory", () => {
			const docsPath = new Path("catalog/docs");
			const articlePath = new Path("catalog/.gramax/fragments/article.md");

			const result = (linkCreater as any)._getArticleProviderRootPath(
				articlePath,
				docsPath.rootDirectory,
				docsPath,
			);

			expect(result).toEqual(docsPath.rootDirectory);
		});

		test("handles nested docsPath correctly", () => {
			const docsPath = new Path("catalog/docs/docs");
			const articlePath = new Path("catalog/docs/docs/deep/folder/article.md");

			const result = (linkCreater as any)._getArticleProviderRootPath(
				articlePath,
				docsPath.rootDirectory,
				docsPath,
			);

			expect(result).toEqual(docsPath);
		});

		test("handles .gramax path with nested structure", () => {
			const docsPath = new Path("catalog/docs/docs");
			const articlePath = new Path("catalog/.gramax/deep/folder/article.md");

			const result = (linkCreater as any)._getArticleProviderRootPath(
				articlePath,
				docsPath.rootDirectory,
				docsPath,
			);

			expect(result).toEqual(docsPath.rootDirectory);
		});
	});
});
