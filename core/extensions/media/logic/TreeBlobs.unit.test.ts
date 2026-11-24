/** @jest-environment node */
import { TreeBlobs } from "@ext/media/logic/TreeBlobs";

const blob = (size: number) => Buffer.alloc(size, 1);

describe("TreeBlobs", () => {
	it("keeps the blobs it read within its budget, dropping the least recently used first", async () => {
		const blobs = new TreeBlobs(250);
		const load = jest.fn(async () => blob(100));

		await blobs.read("a", 100, load);
		await blobs.read("b", 100, load);
		await blobs.read("a", 100, load);
		await blobs.read("c", 100, load);
		await blobs.read("a", 100, load);
		await blobs.read("b", 100, load);

		expect(load).toHaveBeenCalledTimes(4);
	});

	it("forgets a blob nobody asked for a while, and keeps none larger than its budget", async () => {
		let now = 0;
		const blobs = new TreeBlobs(250, 1000, () => now);
		const load = jest.fn(async () => blob(100));

		await blobs.read("a", 100, load);
		now = 1000;
		await blobs.read("a", 100, load);
		await blobs.read("huge", 300, load);
		await blobs.read("huge", 300, load);

		expect(load).toHaveBeenCalledTimes(4);
	});

	it("reads a blob again after a failed read", async () => {
		const blobs = new TreeBlobs(250);
		const load = jest.fn().mockRejectedValueOnce(new Error("busy")).mockResolvedValue(blob(100));

		await expect(blobs.read("a", 100, load)).rejects.toThrow("busy");
		expect(await blobs.read("a", 100, load)).toEqual(blob(100));
	});
});
