/** @jest-environment node */

import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { createEventEmitter } from "@core/Event/EventEmitter";
import Path from "@core/FileProvider/Path/Path";
import { Article, type ArticleProps } from "@core/FileStructue/Article/Article";
import { Catalog } from "@core/FileStructue/Catalog/Catalog";
import { Category } from "@core/FileStructue/Category/Category";
import type FileStructure from "@core/FileStructue/FileStructure";
import type { MakeResourceUpdater } from "@core/Resource/ResourceUpdaterFactory";
import ArticleConflictEvents from "@ext/git/core/GitConflict/ArticleConflictEvents";
import type Repository from "@ext/git/core/Repository/Repository";
import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import type ParserContext from "@ext/markdown/core/Parser/ParserContext/ParserContext";
import Navigation from "@ext/navigation/catalog/main/logic/Navigation";
import ApplicationCache from "./ApplicationCache";

setFlagsFromString("--expose-gc");
const collectGarbage = runInNewContext("gc") as () => void;

test("a reordered new article stays reachable in cached navigation after GC, autosave and rename", async () => {
	const saved = new Map<string, ArticleProps>();
	const fp = {
		isReadOnly: false,
		at: () => fp,
		exists: async (path: Path) => saved.has(path.value),
		write: async () => {},
		move: async (from: Path, to: Path) => {
			saved.set(to.value, saved.get(from.value)!);
			saved.delete(from.value);
		},
	};
	const fs = {
		fp,
		events: createEventEmitter(),
		assertCatalogWritable: async () => {},
		saveArticle: async (path: Path, _content: string, props: ArticleProps) => {
			saved.set(path.value, { ...props });
			return 1;
		},
		createArticle: async (path: Path, parent: Category) =>
			new Article({
				ref: { path, storageId: "disk" },
				parent,
				props: {},
				logicPath: path.stripDotsAndExtension,
				content: "",
				lastModified: 0,
				fs: fs as unknown as FileStructure,
			}),
		moveArticle: async (article: Article, path: Path) => fp.move(article.ref.path, path),
		makeArticleByProps: async (path: Path, props: ArticleProps, content: string, parent: Category) =>
			new Article({
				ref: { path, storageId: "disk" },
				parent,
				props,
				logicPath: path.stripDotsAndExtension,
				content,
				lastModified: 0,
				fs: fs as unknown as FileStructure,
			}),
	};
	const root = new Category({
		ref: { path: new Path("docs/_index.md"), storageId: "disk" },
		parent: null,
		props: {},
		logicPath: "docs",
		content: "",
		lastModified: 0,
		fs: fs as unknown as FileStructure,
		items: [],
		directory: new Path("docs"),
	});
	const catalog = new Catalog({
		name: "docs",
		basePath: new Path("docs"),
		rootCaterogyRef: root.ref,
		root,
		isReadOnly: false,
		fp: fp as never,
		fs: fs as unknown as FileStructure,
	});
	const manifest = {
		read: async () => ({ files: {}, operations: {} }),
		removeConflict: async () => {},
	};
	catalog.setRepository({
		conflictManifest: manifest,
		resetCachedStatus: () => {},
		getState: async () => ({ inner: { value: "ready" } }),
	} as unknown as Repository);
	const makeResourceUpdater = (() => ({ update: async () => {} })) as unknown as MakeResourceUpdater;
	const first = await catalog.createArticle(makeResourceUpdater, "", undefined, true);
	const article = await catalog.createArticle(makeResourceUpdater, "", undefined, true, first.ref);
	await article.setOrder(0.5);
	await root.sortItems();

	const cache = new ApplicationCache();
	const scope = { workspacePath: "/workspace", catalogName: catalog.name };
	const changeToken = catalog.events.on("files-changed", () => cache.invalidateCatalog(scope));
	const nav = new Navigation({ cache, workspacePath: scope.workspacePath, contextKey: "test" });
	expect((await nav.getCatalogNav(catalog, article.ref.path.value))[0].ref.path).toBe("docs/untitled-2.md");

	const formatter = new MarkdownFormatter();
	const conflictEvents = new ArticleConflictEvents(formatter);
	conflictEvents.mount();
	await new Promise((done) => setImmediate(done));
	collectGarbage();
	const context = { getArticle: () => article, getCatalog: () => catalog } as unknown as ParserContext;
	const markdown = await formatter.render({ type: "doc", content: [{ type: "paragraph" }] }, context);
	await article.updateContent(markdown);
	await catalog.updateItemProps(article, { title: "Разработка" }, makeResourceUpdater);
	await catalog.updateItemProps(
		article,
		{ fileName: "razrabotka", title: "Разработка" } as never,
		makeResourceUpdater,
	);

	const links = await nav.getCatalogNav(catalog, "docs/razrabotka.md");
	expect(links[0]).toMatchObject({
		ref: { path: "docs/razrabotka.md" },
		title: "Разработка",
		isCurrentLink: true,
	});
	expect(links.some((link) => link.ref.path === "docs/untitled-2.md")).toBe(false);
	expect(catalog.findItemByItemPath(new Path("docs/razrabotka.md"))).toBe(article);
	expect(saved.get("docs/razrabotka.md")).toMatchObject({ title: "Разработка", order: 0.5 });
	catalog.events.off(changeToken);
});
