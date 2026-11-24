import { createEventEmitter } from "@core/Event/EventEmitter";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type CatalogEvents from "@core/FileStructue/Catalog/CatalogEvents";
import type FileStructure from "@core/FileStructue/FileStructure";
import type { FSEvents } from "@core/FileStructue/FileStructure";
import type { ItemEvents } from "@core/FileStructue/Item/Item";
import CatalogLinksProvider from "./CatalogLinksProvider";

const createArticle = () => {
	const isNull = jest.fn(async () => true);
	const events = createEventEmitter<ItemEvents>();
	const article = { events, parsedContent: { isNull } } as unknown as Article;
	return { article, events, isNull };
};

describe("CatalogLinksProvider", () => {
	test("tracks the content of articles created in its own catalog or its reloaded copy only", async () => {
		const fsEvents = createEventEmitter<FSEvents>();
		const fs = { events: fsEvents } as unknown as FileStructure;
		const catalogOf = (name: string) =>
			({ basePath: new Path(name), events: createEventEmitter<CatalogEvents>() }) as unknown as Catalog;
		const own = catalogOf("own");
		new CatalogLinksProvider(fs, own);

		const created = [
			{ catalog: own, ...createArticle() },
			{ catalog: catalogOf("other"), ...createArticle() },
			{ catalog: catalogOf("own"), ...createArticle() },
		];
		for (const { catalog, article, events } of created) {
			fsEvents.emitSync("before-item-create", { catalog, mutableItem: { item: article } });
			await events.emit("item-update-content", { item: article } as never);
		}

		expect(created.map(({ isNull }) => isNull.mock.calls.length)).toEqual([1, 0, 1]);
	});
});
