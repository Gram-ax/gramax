/**
 * @jest-environment node
 */

import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import ApplicationCache from "@app/cache/ApplicationCache";
import { createEventEmitter } from "@core/Event/EventEmitter";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { Article } from "@core/FileStructue/Article/Article";
import { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type { CatalogProps } from "@core/FileStructue/Catalog/CatalogProps";
import { Category } from "@core/FileStructue/Category/Category";
import type FileStructure from "@core/FileStructue/FileStructure";
import type { MakeResourceUpdater } from "@core/Resource/ResourceUpdaterFactory";
import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import Navigation from "@ext/navigation/catalog/main/logic/Navigation";
import type { CategoryLink } from "@ext/navigation/NavigationLinks";

setFlagsFromString("--expose-gc");
const collectGarbage = runInNewContext("gc") as () => void;
const makeResourceUpdater = (() => ({
	update: async () => {},
	updateOtherArticlesBatch: async () => {},
	parseLinkingTo: async () => {},
})) as unknown as MakeResourceUpdater;

const collectTokens = async () => {
	await new Promise((done) => setImmediate(done));
	collectGarbage();
};

describe("Catalog item subscriptions", () => {
	let fp: FileProvider;
	let catalog: Catalog;

	beforeEach(() => {
		fp = {
			isReadOnly: false,
			at: () => fp,
			getItemRef: (path: Path) => ({ path, storageId: "test" }),
			write: async () => {},
			move: async () => {},
			exists: async () => false,
			readdir: async () => [],
		} as unknown as FileProvider;
		const fs = {
			fp,
			events: createEventEmitter(),
			saveArticle: async () => 1,
			createArticle: async (path: Path, parent: Category) => makeArticle(path, parent),
			createCategory: async (path: Path, parent: Category) => makeCategory(path, parent),
			moveCategory: async () => {},
			makeCategory: async (path: Path, parent: Category, _catalog: Catalog, indexPath: Path) => {
				const category = makeCategory(indexPath, parent);
				category.items.push(makeArticle(path.join(new Path("child.md")), category));
				return category;
			},
		} as unknown as FileStructure;
		const makeArticle = (path: Path, parent: Category) =>
			new Article({
				ref: fp.getItemRef(path),
				parent,
				fs,
				content: "Body",
				props: { order: 1 },
				logicPath: path.stripDotsAndExtension,
				lastModified: 0,
			});
		const makeCategory = (path: Path, parent: Category) =>
			new Category({
				ref: fp.getItemRef(path),
				parent,
				fs,
				content: "",
				items: [],
				directory: path.parentDirectoryPath,
				props: { order: 2 },
				logicPath: path.parentDirectoryPath.value,
				lastModified: 0,
			});
		const root = new Category<CatalogProps>({
			ref: fp.getItemRef(new Path("docs/.doc-root.yaml")),
			parent: null,
			fs,
			content: "",
			items: [],
			directory: new Path("docs"),
			props: { supportedLanguages: [] } as CatalogProps,
			logicPath: "docs",
			lastModified: 0,
		});
		root.items.push(
			makeArticle(new Path("docs/existing.md"), root),
			makeCategory(new Path("docs/group/_index.md"), root),
		);
		catalog = new Catalog({
			name: "docs",
			root,
			rootCaterogyRef: root.ref,
			basePath: new Path("docs"),
			fp,
			fs,
			isReadOnly: false,
		});
		catalog.bindItemEvents();
	});

	test.each(["loaded article", "loaded category", "created article", "created category", "converted category"])(
		"keeps change and order notifications for a %s after GC and another subscription",
		async (kind) => {
			const existing = catalog.findItemByItemPath<Article>(new Path("docs/existing.md"));
			const item =
				kind === "loaded article"
					? existing
					: kind === "loaded category"
						? catalog.findItemByItemPath<Article>(new Path("docs/group/_index.md"))
						: kind === "created article"
							? await catalog.createArticle(makeResourceUpdater, "Body", undefined, true)
							: kind === "created category"
								? await catalog.createCategory("created")
								: await catalog.createCategoryByArticle(makeResourceUpdater, existing);
			const changed = jest.fn();
			const ordered = jest.fn();
			const catalogChanged = catalog.events.on("files-changed", changed);
			const catalogOrdered = catalog.events.on("item-order-updated", ordered);
			await collectTokens();
			// The first formatter render adds its conflict listeners after the catalog has bound the item.
			const anotherChanged = item.events.on("item-changed", () => {});
			const anotherOrdered = item.events.on("item-order-updated", () => {});

			await item.setOrder(item.order + 0.25);

			expect(changed).toHaveBeenCalledTimes(1);
			expect(ordered).toHaveBeenCalledTimes(1);
			item.events.off(anotherChanged);
			item.events.off(anotherOrdered);
			catalog.events.off(catalogChanged);
			catalog.events.off(catalogOrdered);
		},
	);

	test("repeated binding delivers each change once", async () => {
		catalog.bindItemEvents();
		catalog.bindItemEvents();
		const changed = jest.fn();
		const ordered = jest.fn();
		const changedToken = catalog.events.on("files-changed", changed);
		const orderedToken = catalog.events.on("item-order-updated", ordered);
		const item = catalog.findItemByItemPath<Article>(new Path("docs/existing.md"));

		await item.setOrder(0.5);

		expect(changed).toHaveBeenCalledTimes(1);
		expect(ordered).toHaveBeenCalledTimes(1);
		catalog.events.off(changedToken);
		catalog.events.off(orderedToken);
	});

	test("keeps notifying after an item is moved to another category", async () => {
		const item = catalog.findItemByItemPath<Article>(new Path("docs/existing.md"));
		const moved = await catalog.moveItem(
			item.ref,
			fp.getItemRef(new Path("docs/group/moved.md")),
			makeResourceUpdater,
		);
		const changed = jest.fn();
		const token = catalog.events.on("files-changed", changed);

		await (moved as Article).updateContent("Moved and edited");

		expect(changed).toHaveBeenCalledTimes(1);
		catalog.events.off(token);
	});

	test("invalidates navigation when a rebuilt child is edited after renaming its category", async () => {
		const category = catalog.findItemByItemPath<Category>(new Path("docs/group/_index.md"));
		await catalog.updateItemProps(
			category,
			{ fileName: "renamed", title: "Renamed" } as ClientArticleProps,
			makeResourceUpdater,
		);
		const child = category.items[0] as Article;
		const cache = new ApplicationCache();
		const scope = { workspacePath: "/workspace", catalogName: catalog.name };
		const changed = jest.fn(() => cache.invalidateCatalog(scope));
		const token = catalog.events.on("files-changed", changed);
		jest.spyOn(catalog, "getPathname").mockImplementation(async (item) => `/${item.logicPath}`);
		const navigation = new Navigation({ cache, workspacePath: scope.workspacePath, contextKey: "same" });
		await navigation.getCatalogNav(catalog, child.ref.path.value);

		child.props.title = "Edited child";
		await child.updateContent("Edited after category rename");
		const links = await navigation.getCatalogNav(catalog, child.ref.path.value);
		const renamed = links.find((link) => link.ref.path === category.ref.path.value) as CategoryLink;

		expect(changed).toHaveBeenCalledTimes(1);
		expect(renamed.items[0]).toMatchObject({ title: "Edited child", isCurrentLink: true });
		catalog.events.off(token);
	});
});
