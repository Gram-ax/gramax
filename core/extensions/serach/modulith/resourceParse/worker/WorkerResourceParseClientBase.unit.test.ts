import type { ResourceParseWorkerInMessage } from "@ext/serach/modulith/resourceParse/worker/types";
import { type ResourceParseWorker, WorkerResourceParseClientBase } from "./WorkerResourceParseClientBase";

class ImmediateResourceParseClient extends WorkerResourceParseClientBase {
	readonly posted: { message: ResourceParseWorkerInMessage; transfer?: Transferable[] }[] = [];

	protected override _createWorker(): ResourceParseWorker {
		return {
			postMessage: (message, transfer) => {
				this.posted.push({ message, transfer });
				void this._handleMessage({ type: "result", requestId: message.requestId, items: undefined });
			},
			terminate: async () => {},
			addEventListener: () => {},
			removeEventListener: () => {},
		};
	}
}

describe("WorkerResourceParseClientBase", () => {
	it("moves a resource to the parse worker instead of copying it", async () => {
		const client = new ImmediateResourceParseClient();
		const data = Buffer.from(new ArrayBuffer(16));

		await client.parseResource("article" as never, "report.pdf", "pdf", data);

		expect(client.posted[0].transfer).toEqual([data.buffer]);
	});

	it("copies a resource that shares its buffer with other data", async () => {
		const client = new ImmediateResourceParseClient();
		const data = Buffer.from(new ArrayBuffer(16), 4, 8);

		await client.parseResource("article" as never, "report.pdf", "pdf", data);

		expect(client.posted[0].transfer).toEqual([]);
	});
});
