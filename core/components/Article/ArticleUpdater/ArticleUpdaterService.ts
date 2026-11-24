import type { ClientItemRef } from "@core/SitePresenter/SitePresenter";
import type { EditArticlePageData } from "@core/SitePresenter/types/ArticlePage";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";

export interface ArticleUpdateOptions {
	keepLocalEdits?: boolean;
}

export interface ArticleUpdate {
	isStale: (data: EditArticlePageData) => boolean;
	apply: (data: EditArticlePageData) => void;
}

export type BeginArticleUpdate = (options: ArticleUpdateOptions) => ArticleUpdate;

class ArticleUpdater {
	private _beginUpdate: BeginArticleUpdate;
	private _isShown: (ref: ClientItemRef) => boolean;
	private _listeners = new Set<(data: EditArticlePageData) => void>();

	bindUpdate(beginUpdate: BeginArticleUpdate, isShown: (ref: ClientItemRef) => boolean) {
		this._beginUpdate = beginUpdate;
		this._isShown = isShown;
	}

	onUpdated(listener: (data: EditArticlePageData) => void) {
		this._listeners.add(listener);
		return () => this._listeners.delete(listener);
	}

	async update(apiUrlCreator: ApiUrlCreator, options: ArticleUpdateOptions = {}) {
		if (!this._beginUpdate) return;
		// No article is open (workspace home page, catalog home) — there is nothing to refresh.
		// Asking `page/getArticlePageData` without a path crashed the app instead (#910).
		if (!apiUrlCreator?.articlePath) return;
		const pending = this._beginUpdate(options);
		const data = await this._getUpdateDate(apiUrlCreator);
		// The reader may have moved to another article while this was read — a sync finishing late.
		if (!data || !this._isShown(data.articleProps.ref)) return;

		if (pending.isStale(data)) return;

		pending.apply(data);
		this._listeners.forEach((listener) => listener(data));
	}

	private async _getUpdateDate(apiUrlCreator: ApiUrlCreator): Promise<EditArticlePageData | null> {
		const response = await FetchService.fetch(apiUrlCreator.getArticlePageData());
		if (!response?.ok) return null;
		const body = (await response.json?.()) as { data?: EditArticlePageData } | null;
		return body?.data ?? null;
	}
}

const ArticleUpdaterService = new ArticleUpdater();

export default ArticleUpdaterService;
