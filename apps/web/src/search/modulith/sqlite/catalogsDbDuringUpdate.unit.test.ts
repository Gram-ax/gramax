/**
 * @jest-environment node
 */
import { createSearchTokenizer } from "@ext/serach/modulith/createSearchTokenizer";
import { handleMessage } from "@ext/serach/modulith/search/worker/modulithSearch.base.worker";
import type { SearchWorkerInMessage, SearchWorkerOutMessage } from "@ext/serach/modulith/search/worker/types";
import { SqliteArticlePayloads } from "@ext/serach/modulith/sqlite/SqliteArticlePayloads";
import { createSqliteIndex } from "@ics/article-search-sqlite";
import { WasmSqliteDriver } from "./WasmSqliteDriver";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A worker whose index holds each commit until `open()`; the files it asks for are not there. */
const workerHoldingCommits = async () => {
	const { default: sqlite3InitModule } = await import("@sqlite.org/sqlite-wasm");
	const sqlite3 = await sqlite3InitModule();
	const driver = new WasmSqliteDriver(new sqlite3.oo1.DB(":memory:"), sqlite3.capi);
	const index = createSqliteIndex(driver, createSearchTokenizer());
	let open: () => void = () => {};
	const held = new Promise<void>((resolve) => {
		open = resolve;
	});
	const replies: SearchWorkerOutMessage[] = [];

	const send = (message: SearchWorkerInMessage): Promise<void> =>
		handleMessage(message, {
			postMessage: (reply) => {
				if (reply.type === "fs") void send({ type: "fs", requestId: reply.requestId, ok: true, result: false });
				else replies.push(reply);
			},
			getIndexFactory: () => async () => ({
				reader: index,
				writer: index,
				payloads: new SqliteArticlePayloads(driver),
				commit: async () => {
					await held;
					await index.commit();
				},
				close: async () => {},
				isEmpty: () => true,
				catalogsDb: async () => true,
			}),
		});

	await send({ type: "init", requestId: "init", tenant: "t", cacheRoot: "/c", articleStorageRoot: "/s" });
	return {
		send,
		replies,
		open,
		answered: (id: string) => replies.some((reply) => "requestId" in reply && reply.requestId === id),
	};
};

describe("A mark of a write sent while an index pass runs", () => {
	test("is answered before the pass ends", async () => {
		const worker = await workerHoldingCommits();
		void worker.send({ type: "update", requestId: "update", args: { articles: [] } });
		await flush();

		void worker.send({
			type: "catalogsDb",
			requestId: "dirty",
			request: { kind: "dirty", paths: ["/mnt/docs/a"] },
		});
		await flush();

		expect(worker.answered("update")).toBe(false);
		expect(worker.answered("dirty")).toBe(true);
		worker.open();
	});
});
