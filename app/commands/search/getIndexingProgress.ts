import { ResponseKind } from "@app/types/ResponseKind";
import { genNDJson } from "@core/utils/genNDJson";
import type { IndexUpdatedItem, ResourceFilter } from "@ext/serach/Searcher";
import { isSearcherType, type SearcherType } from "@ext/serach/SearcherManager";
import { Command } from "../../types/Command";

/**
 * The search dialog starts a reindex and opens the stream at once, and a first build registers its progress only a
 * few awaits later: the stream's first look finds nothing. It looks again soon for a while, so the bar shows from the
 * start, a build shorter than a second included, then settles to the usual pace.
 */
const STARTUP_POLL_MS = 100;
const STARTUP_MS = 3000;
const POLL_MS = 1000;

const getIndexingProgress: Command<
	{ type?: SearcherType; resourceFilter?: ResourceFilter; signal?: AbortSignal },
	{ mime: string; iterator: AsyncGenerator<string, void, void> }
> = Command.create({
	path: "search/getIndexingProgress",

	kind: ResponseKind.stream,

	do({ type, resourceFilter, signal }) {
		const searcher = this._app.searcherManager.getSearcher(type);

		let version = 0;
		const versionChange = async function* () {
			const current = await searcher.indexVersion();
			if (current === version) return;
			version = current;
			yield `${JSON.stringify({ type: "updated", version } satisfies IndexUpdatedItem)}\n`;
		};

		const generator = async function* () {
			const openedAt = Date.now();
			yield* versionChange();
			while (true) {
				if (signal?.aborted) {
					break;
				}

				const ndJson = genNDJson(searcher.progress({ resourceFilter, signal }));
				for await (const item of ndJson) {
					if (signal?.aborted) {
						break;
					}

					yield item;
					yield* versionChange();
				}

				yield* versionChange();

				const poll = Date.now() - openedAt < STARTUP_MS ? STARTUP_POLL_MS : POLL_MS;
				await new Promise((resolve) => setTimeout(resolve, poll));
			}
		};

		return {
			mime: "application/x-ndjson",
			iterator: generator(),
		};
	},

	params(_, q, _body, signal) {
		return {
			type: isSearcherType(q.type) ? q.type : null,
			resourceFilter: q.resourceFilter as ResourceFilter | undefined,
			signal,
		};
	},
});

export default getIndexingProgress;
