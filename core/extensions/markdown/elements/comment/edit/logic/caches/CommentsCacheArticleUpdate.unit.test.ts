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

const comment = { comment: { user: { mail: "reviewer@example.com" } } };

// Counting resolves each comment asynchronously, as CommentProvider.getComment does.
const commentProvider = {
	countCommentsRecursively: async (_tree: unknown, _path: Path, push: (mail: string, id: string) => void) => {
		await new Promise((resolve) => setTimeout(resolve, 0));
		push("reviewer@example.com", "comment-id");
	},
	getComments: async () => ({ "comment-id": { parsedData: comment, stringifiedData: comment } }),
} as unknown as CommentProvider;

describe.each([
	["CommentsCountCache", CommentsCountCache],
	["CommentsSearchCache", CommentsSearchCache],
])("%s", (_name, Cache) => {
	test("stores every comment of an article after its content changes", async () => {
		const fsEvents = createEventEmitter<FSEvents>();
		const fs = { events: fsEvents } as unknown as FileStructure;
		const fp = { exists: jest.fn(async () => false) } as unknown as FileProvider;
		const catalog = {
			basePath: new Path("notes"),
			events: createEventEmitter<CatalogEvents>(),
			repo: { events: createEventEmitter<RepositoryEvents>() },
		} as unknown as Catalog;
		const cache = new Cache(fp, fs, catalog, commentProvider);
		const updateArticle = jest.spyOn(cache, "updateArticle").mockResolvedValue();

		const events = createEventEmitter<ItemEvents>();
		const article = {
			events,
			ref: { path: new Path("notes/article.md") },
			parsedContent: {
				isNull: async () => false,
				read: async (fn: (p: unknown) => unknown) => fn({ editTree: {} }),
			},
			getContent: async () => "text",
		} as unknown as Article;
		fsEvents.emitSync("before-item-create", { catalog, mutableItem: { item: article } });
		await events.emit("item-update-content", { item: article } as never);

		expect(updateArticle).toHaveBeenCalledTimes(1);
		expect(Object.keys(updateArticle.mock.calls[0][1])).toEqual(["comment-id"]);
	});
});
