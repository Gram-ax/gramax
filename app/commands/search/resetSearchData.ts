import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type { IndexRefresh } from "@ext/serach/Searcher";
import { isSearcherType, type SearcherType } from "@ext/serach/SearcherManager";
import { Command } from "../../types/Command";

const resetSearchData: Command<{ type?: SearcherType; force?: boolean; catalogName?: string }, IndexRefresh> =
	Command.create({
		path: "search/resetSearchData",

		middlewares: [new DesktopModeMiddleware()],

		kind: ResponseKind.json,

		async do({ type, force, catalogName }) {
			const searcher = this._app.searcherManager.getSearcher(type);
			const before = await searcher.indexVersion();
			await searcher.updateIndex({ force, catalogName });
			const version = await searcher.indexVersion();
			return { changed: version !== before, version };
		},

		params(_, q) {
			return {
				type: isSearcherType(q.type) ? q.type : null,
				force: q.force ? q.force === "true" : undefined,
				catalogName: q.catalogName,
			};
		},
	});

export default resetSearchData;
