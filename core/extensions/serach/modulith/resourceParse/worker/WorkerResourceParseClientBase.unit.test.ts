import type { ResourceParseWorkerInMessage } from "@ext/serach/modulith/resourceParse/worker/types";
import { type ResourceParseWorker, WorkerResourceParseClientBase } from "./WorkerResourceParseClientBase";

class ImmediateResourceParseClient extends WorkerResourceParseClientBase {
	readonly posted: { message: ResourceParseWorkerInMessage; transfer?: Transferable[] }[] = [];
	workersCreated = 0;

	protected override _createWorker(): ResourceParseWorker {
		this.workersCreated++;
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

	it("sends its memory limit with every request", async () => {
		const client = new ImmediateResourceParseClient(200 * 1024 * 1024);

		await client.parseResource("article" as never, "report.pdf", "pdf", Buffer.from(new ArrayBuffer(16)));

		expect(client.posted[0].message.maxMemoryBytes).toBe(200 * 1024 * 1024);
	});

	const parseTimes = async (client: ImmediateResourceParseClient, times: number) => {
		for (let i = 0; i < times; i++) {
			await client.parseResource("article" as never, "report.pdf", "pdf", Buffer.from(new ArrayBuffer(16)));
		}
	};

	it("keeps one worker for a whole run by default: every fresh worker is a chance for a failed parse", async () => {
		const client = new ImmediateResourceParseClient();

		await parseTimes(client, 21);

		expect(client.workersCreated).toBe(1);
	});

	it("names the failure of a worker request in its error", async () => {
		class FailingClient extends ImmediateResourceParseClient {
			protected override _createWorker(): ResourceParseWorker {
				return {
					...super._createWorker(),
					postMessage: (message) =>
						void this._handleMessage({
							type: "error",
							requestId: message.requestId,
							error: { name: "IO", message: "disk is gone" },
						}),
				};
			}
		}

		const parse = new FailingClient().parseResource(
			"article" as never,
			"report.pdf",
			"pdf",
			Buffer.from(new ArrayBuffer(16)),
		);

		await expect(parse).rejects.toThrow("disk is gone");
	});
});
