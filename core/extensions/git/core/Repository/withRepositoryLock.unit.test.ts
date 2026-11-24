import { withRepositoryLock } from "./withRepositoryLock";

describe("Repository path lock without Web Locks", () => {
	test("holds the same path until the entire operation settles", async () => {
		let release: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		const second = jest.fn(async () => "read");
		const first = withRepositoryLock("/workspace/tools", () => held);
		const next = withRepositoryLock("/workspace/tools", second);
		await withRepositoryLock("/workspace/other", async () => undefined);
		expect(second).not.toHaveBeenCalled();
		release();
		await first;
		expect(await next).toBe("read");
	});

	test("releases the path after failure and preserves the original error", async () => {
		const failure = new Error("pull failed");
		const first = withRepositoryLock("/workspace/failed", async () => {
			throw failure;
		});
		const next = withRepositoryLock("/workspace/failed", async () => "recovered");
		await expect(first).rejects.toBe(failure);
		await expect(next).resolves.toBe("recovered");
	});
});
