import type { FsEventPayload, WatchBatchStats } from "@ext/Watchers/FsEvent";
import FsEventsBatchLog from "@ext/Watchers/FsEventsBatchLog";

const stats = (over: Partial<WatchBatchStats> = {}): WatchBatchStats => ({
	seq: 1,
	raw: 1,
	excluded: 0,
	outsideRoot: 0,
	unmapped: 0,
	renamesCoalesced: 0,
	duplicates: 0,
	rescan: false,
	emitted: 1,
	...over,
});

const payload = (id: number, over: Partial<WatchBatchStats> = {}): FsEventPayload => ({
	id,
	events: [{ relPath: "notes/a.md", kind: { type: "modified" } }],
	stats: stats(over),
});

describe("FsEventsBatchLog", () => {
	test("sums the native stats of every payload in the batch", () => {
		const log = new FsEventsBatchLog();
		log.payloadReceived(payload(7, { seq: 1, raw: 5, excluded: 3, duplicates: 1 }), 1000);
		log.payloadReceived(payload(7, { seq: 3, raw: 2, outsideRoot: 1, rescan: true }), 1100);
		log.payloadReceived(payload(9, { seq: 1, renamesCoalesced: 2, unmapped: 4 }), 1200);

		expect(log.takeBatch(1500)).toEqual({
			"fs.watcherIds": [7, 9],
			"fs.payloads": 3,
			"fs.rust.seq": ["7:1", "7:3", "9:1"],
			"fs.rust.raw": 8,
			"fs.rust.excluded": 3,
			"fs.rust.outsideRoot": 1,
			"fs.rust.unmapped": 4,
			"fs.rust.renamesCoalesced": 2,
			"fs.rust.duplicates": 1,
			"fs.rust.rescan": true,
			"fs.queuedMs": 500,
			"fs.pausedBy": [],
			"fs.pausedMs": [],
		});
	});

	test("forgets what it handed over", () => {
		const log = new FsEventsBatchLog();
		log.payloadReceived(payload(1), 1000);
		log.takeBatch(1100);

		expect(log.takeBatch(1200)).toMatchObject({ "fs.payloads": 0, "fs.watcherIds": [], "fs.queuedMs": 0 });
	});

	test("reports the commands that held the batch back, with their duration", () => {
		const log = new FsEventsBatchLog();
		log.pauseStarted("storage/sync", 1000);
		log.payloadReceived(payload(1), 1200);
		log.pauseSettled("storage/sync", 1700);

		expect(log.takeBatch(1800)).toMatchObject({
			"fs.pausedBy": ["storage/sync"],
			"fs.pausedMs": [700],
			"fs.queuedMs": 600,
		});
	});

	test("a pause that ended with nothing queued is not reported", () => {
		const log = new FsEventsBatchLog();
		log.pauseStarted("storage/sync", 1000);
		log.pauseSettled("storage/sync", 1100);
		log.payloadReceived(payload(1), 1200);

		expect(log.takeBatch(1300)).toMatchObject({ "fs.pausedBy": [], "fs.pausedMs": [] });
	});

	test("a pause still running stays for the batch it ends up holding", () => {
		const log = new FsEventsBatchLog();
		log.pauseStarted("versionControl/branch/checkout", 1000);
		log.payloadReceived(payload(1), 1100);
		expect(log.takeBatch(1150)).toMatchObject({ "fs.pausedBy": [] });

		log.payloadReceived(payload(1, { seq: 2 }), 1200);
		log.pauseSettled("versionControl/branch/checkout", 1400);
		expect(log.takeBatch(1500)).toMatchObject({
			"fs.pausedBy": ["versionControl/branch/checkout"],
			"fs.pausedMs": [400],
		});
	});
});
