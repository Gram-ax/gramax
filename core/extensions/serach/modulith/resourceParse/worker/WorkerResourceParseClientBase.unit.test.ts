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

	const parseTimes = async (client: ImmediateResourceParseClient, times: number) => {
		for (let i = 0; i < times; i++) {
			await client.parseResource("article" as never, "report.pdf", "pdf", Buffer.from(new ArrayBuffer(16)));
		}
	};

	it("replaces a worker after twenty tasks by default", async () => {
		const client = new ImmediateResourceParseClient();

		await parseTimes(client, 21);

		expect(client.workersCreated).toBe(2);
	});

	const unlimited = { idleTimeoutMs: Number.POSITIVE_INFINITY, maxTasks: Number.POSITIVE_INFINITY };

	it("keeps one worker when a platform lifts the task limit", async () => {
		const client = new ImmediateResourceParseClient(unlimited);

		await parseTimes(client, 21);

		expect(client.workersCreated).toBe(1);
	});

	it("keeps an idle worker when a platform lifts the idle timeout", async () => {
		const client = new ImmediateResourceParseClient(unlimited);

		await parseTimes(client, 1);
		await new Promise((resolve) => setTimeout(resolve, 20));
		await parseTimes(client, 1);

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
