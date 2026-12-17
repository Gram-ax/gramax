/**
 * @jest-environment node
 */

import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import { makeBackend } from "@core/FileStructue/backend/testBackends";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import FileStructure from "@core/FileStructue/FileStructure";
import { mkdtempSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import CommentProvider from "../CommentProvider";
import CommentsCountCache from "./CommentsCountCache";
import { CommentsSearchCache } from "./CommentsSearchCache";

setFlagsFromString("--expose-gc");
const collectGarbage = runInNewContext("gc") as () => void;

const CACHES = [CommentsCountCache, CommentsSearchCache];
const CACHE_NAMES = CACHES.map((Cache) => Cache.name).sort();

describe("the caches of a catalog", () => {
	const fp = MountFileProvider.fromDefault(new Path(mkdtempSync(join(tmpdir(), "gx-catalog-caches-"))));
	const fs = new FileStructure(fp, false, [], makeBackend("js", fp));
	// Which cache was told about which article: [cache class, catalog of the cache, article path].
	let heard: [string, Catalog, string][];

	const build = (name: string) => fs.getCatalogByPath(new Path(name));
	const heardBy = (catalog: Catalog, path: string) =>
		heard
			.filter(([, owner, heardPath]) => owner === catalog && heardPath === path)
			.map(([cache]) => cache)
			.sort();
	const addArticle = async (catalog: Catalog, name: string) => {
		const path = catalog.basePath.join(new Path(name));
		await fp.write(path, "---\ntitle: New\n---\n\nText\n");
		return fs.createArticle(path, catalog.getRootCategory(), null, catalog);
	};

	beforeAll(async () => {
		for (const name of ["first", "second", "third", "fourth"]) {
			await fp.write(new Path(`${name}/.doc-root.yaml`), "");
			await fp.write(new Path(`${name}/article.md`), "---\ntitle: Article\n---\n\nText\n");
		}
	});
	beforeEach(() => {
		heard = [];
		for (const Cache of CACHES)
			jest.spyOn(Cache.prototype as never, "_initArticleEvents").mockImplementation(function (
				this: object,
				article: Article,
			) {
				heard.push([Cache.name, Reflect.get(this, "_catalog") as Catalog, article.ref.path.value]);
			} as never);
	});
	afterAll(() => fp.delete(Path.empty));
	afterEach(() => jest.restoreAllMocks());

	// Listening on the structure, a cache of every catalog built so far was asked about each new item.
	test("are not asked about the items of the catalogs built after them", async () => {
		const listeners = () =>
			(Reflect.get(fs.events, "_listeners") as Map<string, unknown[]>).get("before-item-create")?.length ?? 0;

		await build("first");
		const afterOne = listeners();
		await build("second");
		await build("third");

		expect(listeners()).toBe(afterOne);
	});

	test("hear a new article of their catalog after the garbage collector ran", async () => {
		const catalog = await build("fourth");
		await new Promise((done) => setImmediate(done));
		collectGarbage();
		// Building another catalog subscribes, which is what makes an emitter drop listeners whose tokens are gone.
		await build("first");

		const article = await addArticle(catalog, "after-gc.md");

		expect(heardBy(catalog, article.ref.path.value)).toEqual(CACHE_NAMES);
	});

	test("hear the items of the tree their catalog takes over when it is rebuilt", async () => {
		const catalog = await build("second");
		catalog.events.on("update", async (arg) => {
			arg.catalog = await build("second");
		});
		heard = [];

		await catalog.update();

		const article = catalog.findItemByItemPath<Article>(new Path("second/article.md"));
		expect(article).toBeTruthy();
		// The catalog the tree was built for is a different object, with caches of its own.
		expect(heardBy(catalog, article.ref.path.value)).toEqual(CACHE_NAMES);
	});

	test("hear a checkout of their catalog after the garbage collector ran", async () => {
		const invalidated = CACHES.map((Cache) => jest.spyOn(Cache.prototype, "invalidate").mockResolvedValue());
		const reread = jest
			.spyOn(CommentProvider.prototype as never, "_onCheckout")
			.mockImplementation((() => {}) as never);
		const catalog = await build("third");
		await new Promise((done) => setImmediate(done));
		collectGarbage();
		// Another listener of the same event is what makes an emitter drop listeners whose tokens are gone.
		catalog.events.on("checkout", () => {});

		await catalog.events.emit("checkout", {} as never);

		for (const spy of invalidated) expect(spy).toHaveBeenCalled();
		expect(reread).toHaveBeenCalled();
	});
});
