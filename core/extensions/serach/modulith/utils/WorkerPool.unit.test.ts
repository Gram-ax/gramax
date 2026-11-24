import { type PoolWorker, WorkerPool } from "./WorkerPool";

describe("WorkerPool", () => {
	it("replaces a worker once it has run its share of tasks", async () => {
		const workers: (PoolWorker & { terminate: jest.Mock })[] = [];
		const pool = new WorkerPool(
			1,
			60 * 1000,
			() => {
				const worker = { terminate: jest.fn(async () => {}), addEventListener() {}, removeEventListener() {} };
				workers.push(worker);
				return worker;
			},
			2,
		);

		for (let i = 0; i < 3; i++) await pool.run(() => {});

		expect(workers).toHaveLength(2);
		expect(workers[0].terminate).toHaveBeenCalledTimes(1);
		expect(workers[1].terminate).not.toHaveBeenCalled();
		await pool.terminate();
	});
});
