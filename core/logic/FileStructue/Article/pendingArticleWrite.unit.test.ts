import { awaitPendingArticleWrite, beginArticleWrite, trackArticleWrite } from "./pendingArticleWrite";

const CATALOG = "catalog";

describe("pendingArticleWrite", () => {
	test("a read waits for a write already begun for the same article", async () => {
		const release = beginArticleWrite(CATALOG, "a.md");

		let readSettled = false;
		const read = awaitPendingArticleWrite(CATALOG, "a.md").then(() => {
			readSettled = true;
		});

		await Promise.resolve();
		await Promise.resolve();
		expect(readSettled).toBe(false);

		release();
		await read;

		expect(readSettled).toBe(true);
	});

	test("a read for an article with no write begun resolves immediately", async () => {
		await expect(awaitPendingArticleWrite(CATALOG, "untouched.md")).resolves.toBeUndefined();
	});

	test("a read is not held up by a write begun for a different article", async () => {
		const release = beginArticleWrite(CATALOG, "written.md");

		await expect(awaitPendingArticleWrite(CATALOG, "untouched.md")).resolves.toBeUndefined();

		release();
	});

	test("the same path in a different catalog is a different article", async () => {
		const release = beginArticleWrite("catalog-a", "same.md");

		await expect(awaitPendingArticleWrite("catalog-b", "same.md")).resolves.toBeUndefined();

		release();
	});

	test("releasing twice throws instead of silently double-counting", () => {
		const release = beginArticleWrite(CATALOG, "a.md");
		release();

		expect(() => release()).toThrow();
	});

	test("a second write begun while the first is still in flight keeps the article pending until both release", async () => {
		const releaseFirst = beginArticleWrite(CATALOG, "a.md");
		const releaseSecond = beginArticleWrite(CATALOG, "a.md");

		let readSettled = false;
		const read = awaitPendingArticleWrite(CATALOG, "a.md").then(() => {
			readSettled = true;
		});

		releaseFirst();
		await Promise.resolve();
		await Promise.resolve();
		expect(readSettled).toBe(false);

		releaseSecond();
		await read;

		expect(readSettled).toBe(true);
	});

	test("a tracked write keeps the article pending from the call until it lands", async () => {
		let land!: () => void;
		const write = trackArticleWrite(CATALOG, "tracked.md", () => new Promise<void>((resolve) => (land = resolve)));

		let readSettled = false;
		const read = awaitPendingArticleWrite(CATALOG, "tracked.md").then(() => {
			readSettled = true;
		});

		await Promise.resolve();
		await Promise.resolve();
		const settledWhileWriting = readSettled;

		land();
		await write;
		await read;

		expect(settledWhileWriting).toBe(false);
		expect(readSettled).toBe(true);
	});

	test("a tracked write that fails still clears the mark", async () => {
		const write = trackArticleWrite(CATALOG, "failing.md", async () => {
			throw new Error("write failed");
		});

		await expect(write).rejects.toThrow("write failed");
		await expect(awaitPendingArticleWrite(CATALOG, "failing.md")).resolves.toBeUndefined();
	});
});
