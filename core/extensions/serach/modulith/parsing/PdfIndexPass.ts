import type { ResourceParseFileResult } from "@ext/serach/modulith/resourceParse/ResourceParseClient";
import type { SearchArticleItemMetadata, SearchArticleItems } from "@ext/serach/modulith/SearchArticle";
import { ArticleItemCollector } from "@ics/article-search/article";
import { MultiLock } from "@ics/article-search-utils";
import { LRUCache } from "lru-cache";

export class PdfIndexPass {
	private readonly _locks = new MultiLock();
	private readonly _hashes = new Map<string, string>();
	private readonly _items = new LRUCache<string, SearchArticleItems>({
		max: 128,
		maxSize: 16 * 1024 * 1024,
		sizeCalculation: ({ entries }) => 1 + entries.reduce((size, entry) => size + 256 + entry.text.length * 2, 0),
	});

	async parse(
		path: string,
		articleId: string,
		title: string,
		knownHash: string | undefined,
		parse: () => Promise<ResourceParseFileResult | null>,
	): Promise<ResourceParseFileResult | null> {
		const release = await this._locks.lock(path);
		try {
			const hash = this._hashes.get(path);
			if (hash !== undefined) {
				if (hash === knownHash) return { hash, items: undefined };
				const items = this._items.get(path);
				if (items) return { hash, items: copyPdfItems(items, articleId, title) };
			}

			const result = await parse();
			if (result) {
				if (result.hash !== hash) this._items.delete(path);
				this._hashes.set(path, result.hash);
				if (result.items) this._items.set(path, result.items);
			}
			return result;
		} finally {
			release();
		}
	}
}

const copyPdfItems = (items: SearchArticleItems, articleId: string, title: string): SearchArticleItems => {
	// Preserve the paragraph boundaries used to generate item IDs in the PDF parser.
	const collector = new ArticleItemCollector<SearchArticleItemMetadata>(articleId, title, undefined, {
		maxWords: Number.POSITIVE_INFINITY,
	});
	const parents = [items.rootId];
	for (const entry of items.entries) {
		if (entry.id === items.rootId) continue;
		while (parents.at(-1) !== entry.parentId) {
			collector.exitBlock();
			parents.pop();
		}
		if (!entry.isTitle) {
			collector.addText(entry.text);
			continue;
		}
		collector.enterBlock(entry.text, entry.metadata);
		parents.push(entry.id);
	}
	while (parents.length > 1) {
		collector.exitBlock();
		parents.pop();
	}
	return collector.finish();
};
