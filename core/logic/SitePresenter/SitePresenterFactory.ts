import type ApplicationCache from "@app/cache/ApplicationCache";
import { createApplicationCacheKey } from "@app/cache/createApplicationCacheKey";
import type CustomArticlePresenter from "@core/SitePresenter/CustomArticlePresenter";
import type GitRepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";
import type MarkdownParser from "../../extensions/markdown/core/Parser/Parser";
import type ParserContextFactory from "../../extensions/markdown/core/Parser/ParserContext/ParserContextFactory";
import Navigation from "../../extensions/navigation/catalog/main/logic/Navigation";
import type Context from "../Context/Context";
import SitePresenter from "./SitePresenter";

export default class SitePresenterFactory {
	constructor(
		private _wm: WorkspaceManager,
		private _parser: MarkdownParser,
		private _parserContextFactory: ParserContextFactory,
		private _grp: GitRepositoryProvider,
		private _customArticlePresenter: CustomArticlePresenter,
		private _isReadOnly: boolean,
		private _cache: ApplicationCache,
	) {}

	public fromContext(context: Context, isReadOnly: boolean = this._isReadOnly): SitePresenter {
		const nav = new Navigation({
			cache: this._cache,
			contextKey: createApplicationCacheKey(context, null),
			workspacePath: this._wm.current().path(),
		});
		return new SitePresenter(
			nav,
			this._wm.current(),
			this._parser,
			this._parserContextFactory,
			this._grp,
			this._customArticlePresenter,
			context,
			isReadOnly,
		);
	}
}
