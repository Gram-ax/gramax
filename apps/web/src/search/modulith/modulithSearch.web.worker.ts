// First: msgpackr looks for a global Buffer when it loads
import "./sqlite/installGlobalBuffer";
import {
	defaultGetIndexFactory,
	type HandlerContext,
	handleMessage,
} from "@ext/serach/modulith/search/worker/modulithSearch.base.worker";
import { SEARCH_INDEX_CHANNEL, SearchIndexOwnership } from "@ext/serach/modulith/search/worker/SearchIndexOwnership";
import type { SearchWorkerInMessage } from "@ext/serach/modulith/search/worker/types";
import { openSqliteSearchIndex } from "./sqlite/openSqliteSearchIndex";

const ctx = self as unknown as Worker;
const postToClient: HandlerContext["postMessage"] = (data, transfer) => ctx.postMessage(data, transfer ?? []);

// biome-ignore lint/suspicious/noExplicitAny: the ids of a chunk and an article are the index's own business
const handlerContext: HandlerContext<any, any> = {
	postMessage: postToClient,
	// A static site reads the index its builder wrote; the editor keeps it in SQLite
	getIndexFactory: ({ engine, ...args }) =>
		engine === "sqlite" ? openSqliteSearchIndex : defaultGetIndexFactory(args),
};

const handle = (message: SearchWorkerInMessage, postMessage: HandlerContext["postMessage"]) =>
	handleMessage(message, { ...handlerContext, postMessage });

let ownership: SearchIndexOwnership | undefined;

const route = (message: SearchWorkerInMessage) => {
	if (message?.type === "init" && message.engine === "sqlite" && navigator.locks) {
		ownership = new SearchIndexOwnership({
			id: crypto.randomUUID(),
			locks: navigator.locks,
			channel: new BroadcastChannel(SEARCH_INDEX_CHANNEL),
			postToClient,
			handle,
		});
	}
	return ownership ? ownership.handleClientMessage(message) : handle(message, postToClient);
};

ctx.addEventListener("message", (event: MessageEvent<SearchWorkerInMessage>) => {
	void route(event.data);
});
