import "./asyncUtils"; // Import for extending Array.prototype
import { asyncUtils } from "./asyncUtils";

describe("asyncUtils", () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	describe("mapSequential", () => {
		it("executes callbacks sequentially", async () => {
			const executionOrder: number[] = [];
			const result = await asyncUtils.mapSeq([100, 50, 200], async (delay, index) => {
				await new Promise((resolve) => setTimeout(resolve, delay));
				executionOrder.push(index);
				return delay * 2;
			});

			expect(result).toEqual([200, 100, 400]);
			expect(executionOrder).toEqual([0, 1, 2]);
		});

		it("handles empty array", async () => {
			const result = await asyncUtils.mapSeq([], async (x) => x);
			expect(result).toEqual([]);
		});

		it("stops on error", async () => {
			const callbackSpy = jest
				.fn()
				.mockResolvedValueOnce("success")
				.mockRejectedValueOnce(new Error("test error"));

			await expect(asyncUtils.mapSeq(["a", "b", "c"], callbackSpy)).rejects.toThrow("test error");
			expect(callbackSpy).toHaveBeenCalledTimes(2);
		});
	});

	describe("foreachSequential", () => {
		it("executes callbacks sequentially", async () => {
			const executionOrder: number[] = [];
			await asyncUtils.forEachSeq([100, 50], async (_, index) => {
				await new Promise((resolve) => setTimeout(resolve, 50));
				executionOrder.push(index);
			});

			expect(executionOrder).toEqual([0, 1]);
		});

		it("handles empty array", async () => {
			await asyncUtils.forEachSeq([], async () => {});
		});
	});

	describe("forEachConcurrent", () => {
		// Asserts the subject — how many tasks run at once and when the next one starts — not wall
		// clock. The previous version required `startTimes[0] < 10ms`; a loaded runner gave 74ms and
		// the test went red while `forEachConcurrent` had behaved correctly.
		it("runs no more than the limit at once and starts the next only when a slot frees", async () => {
			let concurrent = 0;
			let maxConcurrent = 0;
			const finished: number[] = [];
			const finishedBeforeStart: number[][] = [];

			await asyncUtils.forEachConcurrent(
				[100, 50, 200, 30],
				async (delay, index) => {
					finishedBeforeStart[index] = [...finished];
					concurrent++;
					maxConcurrent = Math.max(maxConcurrent, concurrent);
					await new Promise((resolve) => setTimeout(resolve, delay));
					concurrent--;
					finished.push(index);
				},
				2,
			);

			expect(maxConcurrent).toBe(2);
			expect(finishedBeforeStart[0]).toEqual([]);
			expect(finishedBeforeStart[1]).toEqual([]);
			expect(finishedBeforeStart[2]).toHaveLength(1);
			expect(finished).toHaveLength(4);
		});

		it("with concurrencyLimit = 1 runs one callback at a time, in input order", async () => {
			const finished: number[] = [];
			await asyncUtils.forEachConcurrent(
				[20, 5, 10],
				async (delay, index) => {
					await new Promise((resolve) => setTimeout(resolve, delay));
					finished.push(index);
				},
				1,
			);

			expect(finished).toEqual([0, 1, 2]);
		});

		it("handles concurrencyLimit = 0", async () => {
			const callback = jest.fn().mockResolvedValue(undefined);
			await asyncUtils.forEachConcurrent([1, 2, 3], callback, 0);
			expect(callback).toHaveBeenCalledTimes(3);
		});
	});

	describe("mapConcurrent", () => {
		it("with concurrencyLimit = 1 runs one callback at a time, in input order", async () => {
			const finished: number[] = [];
			const result = await asyncUtils.mapAsync(
				[20, 5, 10],
				async (delay, index) => {
					await new Promise((resolve) => setTimeout(resolve, delay));
					finished.push(index);
					return delay;
				},
				1,
			);

			expect(finished).toEqual([0, 1, 2]);
			expect(result).toEqual([20, 5, 10]);
		});

		it("handles empty array", async () => {
			const result = await asyncUtils.mapAsync([], async (x) => x, 3);
			expect(result).toEqual([]);
		});
	});

	describe("Array.prototype extensions", () => {
		const maxConcurrentOf = async (run: (callback: () => Promise<void>) => Promise<unknown>) => {
			let concurrent = 0;
			let maxConcurrent = 0;
			await run(async () => {
				concurrent++;
				maxConcurrent = Math.max(maxConcurrent, concurrent);
				await new Promise((resolve) => setTimeout(resolve, 1));
				concurrent--;
			});
			return maxConcurrent;
		};

		it("mapAsync runs five callbacks at once by default", async () => {
			expect(await maxConcurrentOf((callback) => Array(8).fill(0).mapAsync(callback))).toBe(5);
		});

		it("forEachAsync runs no more callbacks at once than its limit", async () => {
			expect(await maxConcurrentOf((callback) => Array(8).fill(0).forEachAsync(callback, 2))).toBe(2);
		});

		it("waitAll, waitAllSettled, waitAny and waitRace wait as their Promise combinators", async () => {
			const promises = [Promise.reject(new Error("first")), Promise.resolve(2)];

			await expect(promises.waitAll()).rejects.toThrow("first");
			expect(await promises.waitAllSettled()).toEqual([
				{ status: "rejected", reason: expect.any(Error) },
				{ status: "fulfilled", value: 2 },
			]);
			expect(await promises.waitAny()).toBe(2);
			await expect(promises.waitRace()).rejects.toThrow("first");
		});

		describe("supports method chaining", () => {
			it("supports method chaining", async () => {
				const result = await [1, 2, 3]
					.mapAsync(async (x) => x * 2, 2)
					.then((arr) => arr.mapAsync(async (x) => x + 1, 2));

				expect(result).toEqual([3, 5, 7]);
			});
		});
	});

	describe("edge cases", () => {
		it("preserves order during concurrent execution", async () => {
			const result = await asyncUtils.mapAsync(
				[1, 2, 3],
				async (value) => {
					await new Promise((resolve) => setTimeout(resolve, Math.random() * 10));
					return value * 2;
				},
				2,
			);

			expect(result).toEqual([2, 4, 6]);
		});

		it("correctly manages promises with large number of tasks", async () => {
			let maxConcurrent = 0;
			let currentConcurrent = 0;

			await asyncUtils.forEachConcurrent(
				Array(1000).fill(0),
				async () => {
					currentConcurrent++;
					maxConcurrent = Math.max(maxConcurrent, currentConcurrent);
					await new Promise((resolve) => setTimeout(resolve, 1));
					currentConcurrent--;
				},
				5,
			);

			expect(maxConcurrent).toBeGreaterThan(0);
			expect(maxConcurrent).toBeLessThanOrEqual(5);
		});
	});
});
