import type { IndexingArticle, IndexWriter } from "@ics/article-search/data/index";

// A transaction past the page cache spills to the file and its journal: on 60 catalogs one commit took 193 s. A commit
// of this much text takes under a second. The index may run ahead of the article storage: writing again changes nothing.
const MAX_UNCOMMITTED_TEXT = 4 * 1024 * 1024;

export class BoundedTransactionWriter implements IndexWriter {
	private _uncommittedText = 0;

	constructor(private readonly _index: IndexWriter & { commit(): Promise<void> }) {}

	putArticle(article: IndexingArticle): void {
		this._index.putArticle(article);
		for (const entry of article.items?.entries ?? []) this._uncommittedText += entry.text.length;
		if (this._uncommittedText < MAX_UNCOMMITTED_TEXT) return;
		this._uncommittedText = 0;
		void this._index.commit();
	}

	deleteArticle(articleId: string): void {
		this._index.deleteArticle(articleId);
	}
}
