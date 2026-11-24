import { createEventEmitter } from "@core/Event/EventEmitter";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type CatalogEvents from "@core/FileStructue/Catalog/CatalogEvents";
import type FileStructure from "@core/FileStructue/FileStructure";
import type { FSEvents } from "@core/FileStructue/FileStructure";
import type { ItemEvents } from "@core/FileStructue/Item/Item";
import type { RepositoryEvents } from "@ext/git/core/Repository/Repository";
import type CommentProvider from "@ext/markdown/elements/comment/edit/logic/CommentProvider";
import CommentsCountCache from "./CommentsCountCache";
import { CommentsSearchCache } from "./CommentsSearchCache";

const catalogOf = (name: string) =>
	({
		name,
		basePath: new Path(name),
		events: createEventEmitter<CatalogEvents>(),
		repo: { events: createEventEmitter<RepositoryEvents>() },
	}) as unknown as Catalog;

const createArticle = (name: string) => {
	const isNull = jest.fn(async () => true);
	const events = createEventEmitter<ItemEvents>();
	const article = { events, ref: { path: new Path(name) }, parsedContent: { isNull } } as unknown as Article;
	return { article, events, isNull };
};

describe.each([
	["CommentsCountCache", CommentsCountCache],
	["CommentsSearchCache", CommentsSearchCache],
])("%s", (_name, Cache) => {
	test("tracks the content of articles created in its own catalog or its reloaded copy only", async () => {
		const fsEvents = createEventEmitter<FSEvents>();
		const fs = { events: fsEvents } as unknown as FileStructure;
		const fp = { exists: jest.fn(async () => false) } as unknown as FileProvider;
		const own = catalogOf("own");
		new Cache(fp, fs, own, {} as CommentProvider);

		const created = [
			{ catalog: own, ...createArticle("own/article.md") },
			{ catalog: catalogOf("other"), ...createArticle("other/article.md") },
			{ catalog: catalogOf("own"), ...createArticle("own/reloaded.md") },
		];
		for (const { catalog, article, events } of created) {
			fsEvents.emitSync("before-item-create", { catalog, mutableItem: { item: article } });
			await events.emit("item-update-content", { item: article } as never);
		}

		expect(created.map(({ isNull }) => isNull.mock.calls.length)).toEqual([1, 0, 1]);
	});
});
