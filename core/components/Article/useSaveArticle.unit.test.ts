import { awaitPendingArticleWrite } from "@core/FileStructue/Article/pendingArticleWrite";
import { snapshot } from "@core-ui/AppBusy";
import { act, renderHook } from "@testing-library/react";
import { useSaveArticle } from "./useSaveArticle";

// Via snapshot rather than window.appBusy: that bridge (AppBusyDebug) is an e2e contract and is
// not imported here.
const saveHolds = () => snapshot().counts.save ?? 0;

type Deferred = { promise: Promise<void>; resolve: () => void; reject: (error: Error) => void };

const deferred = (): Deferred => {
	let resolve!: () => void;
	let reject!: (error: Error) => void;
	const promise = new Promise<void>((done, fail) => {
		resolve = done;
		reject = fail;
	});
	return { promise, resolve, reject };
};

const DELAY_MS = 500;
const CATALOG_NAME = "catalog";
const ARTICLE_PATH = "article.md";

const setup = (articleKey: unknown = { article: ARTICLE_PATH }, articlePath: string = ARTICLE_PATH) =>
	renderHook(
		(props: { delayMs: number; articleKey: unknown; catalogName: string; articlePath: string }) =>
			useSaveArticle(props),
		{ initialProps: { articleKey, articlePath, catalogName: CATALOG_NAME, delayMs: DELAY_MS } },
	);

/** True once `awaitPendingArticleWrite` for this path has actually resolved, not merely been called. */
const pendingWriteSettled = (path: string = ARTICLE_PATH): (() => boolean) => {
	let settled = false;
	void awaitPendingArticleWrite(CATALOG_NAME, path).then(() => {
		settled = true;
	});
	return () => settled;
};

describe("useSaveArticle owns the article save", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => {
		jest.runOnlyPendingTimers();
		jest.useRealTimers();
	});

	test("an edit makes the app busy before the request even starts", () => {
		const { result } = setup();

		act(() => result.current.onContentChanged(async () => {}));

		expect(saveHolds()).toBe(1);
	});

	test("typing keeps a single hold instead of one per keystroke", () => {
		const { result } = setup();

		act(() => {
			result.current.onContentChanged(async () => {});
			result.current.onContentChanged(async () => {});
			result.current.onContentChanged(async () => {});
		});

		expect(saveHolds()).toBe(1);
	});

	test("only the last edit is written when the debounce fires", async () => {
		const { result } = setup();
		const first = jest.fn(async () => {});
		const last = jest.fn(async () => {});

		act(() => {
			result.current.onContentChanged(first);
			result.current.onContentChanged(last);
		});
		// The write queues behind the chain, so it starts a microtask after the timer rather than
		// inside it. Same moment in real time, but the assertion needs the await.
		await act(async () => {
			jest.advanceTimersByTime(DELAY_MS);
		});

		expect(first).not.toHaveBeenCalled();
		expect(last).toHaveBeenCalledTimes(1);
	});

	test("the hold outlives the debounce and drops only when the write is done", async () => {
		const write = deferred();
		const { result } = setup();

		act(() => result.current.onContentChanged(() => write.promise));
		act(() => jest.advanceTimersByTime(DELAY_MS));

		expect(saveHolds()).toBe(1);

		await act(async () => {
			write.resolve();
			await write.promise;
		});

		expect(saveHolds()).toBe(0);
	});

	test("a failed write releases the hold too", async () => {
		const write = deferred();
		const { result } = setup();

		act(() => result.current.onContentChanged(() => write.promise));
		act(() => jest.advanceTimersByTime(DELAY_MS));

		await act(async () => {
			write.reject(new Error("network down"));
			await write.promise.catch(() => {});
		});

		expect(saveHolds()).toBe(0);
	});

	test("an edit during an in-flight write starts its own hold", async () => {
		const first = deferred();
		const { result } = setup();

		act(() => result.current.onContentChanged(() => first.promise));
		act(() => jest.advanceTimersByTime(DELAY_MS));
		act(() => result.current.onContentChanged(async () => {}));

		expect(saveHolds()).toBe(2);

		await act(async () => {
			first.resolve();
			await first.promise;
		});

		expect(saveHolds()).toBe(1);
	});

	test("a title rename takes its hold at the blur, not when the queue reaches it", async () => {
		const blocking = deferred();
		const { result } = setup();

		act(() => result.current.queueTitleRename(() => blocking.promise));
		act(() => result.current.queueTitleRename(async () => {}));

		// The second rename has not started — the queue is busy — but the work is already inevitable.
		expect(saveHolds()).toBe(2);

		await act(async () => {
			blocking.resolve();
			await blocking.promise;
		});

		expect(saveHolds()).toBe(0);
	});

	test("a failed rename does not poison the queue", async () => {
		const { result } = setup();
		const next = jest.fn(async () => {});

		act(() => result.current.queueTitleRename(() => Promise.reject(new Error("rename failed"))));
		act(() => result.current.queueTitleRename(next));

		await act(async () => {
			await Promise.resolve();
			await Promise.resolve();
		});

		expect(next).toHaveBeenCalledTimes(1);
		expect(saveHolds()).toBe(0);
	});
});

describe("useSaveArticle keeps a concurrent read of the article waiting for the write", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => {
		jest.runOnlyPendingTimers();
		jest.useRealTimers();
	});

	// This is the mechanism switching articles and back relies on: parseContent awaits
	// awaitPendingArticleWrite(path) before trusting its cache. A read that finds nothing pending
	// here goes straight to that stale cache — so onContentChanged has to open the window at the
	// same moment it takes the AppBusy hold, not later when the debounced write actually starts.

	test("an edit marks the write pending before the request even starts", async () => {
		const { result } = setup();

		act(() => result.current.onContentChanged(async () => {}));
		const settled = pendingWriteSettled();
		await act(async () => {
			await Promise.resolve();
			await Promise.resolve();
		});
		const settledBeforeDebounce = settled();

		await act(async () => {
			jest.advanceTimersByTime(DELAY_MS);
			await Promise.resolve();
		});

		expect(settledBeforeDebounce).toBe(false);
		expect(settled()).toBe(true);
	});

	test("the pending mark outlives the debounce and clears only when the write is done", async () => {
		const write = deferred();
		const { result } = setup();

		act(() => result.current.onContentChanged(() => write.promise));
		const settled = pendingWriteSettled();
		act(() => jest.advanceTimersByTime(DELAY_MS));

		// The debounce has already fired — the write is dispatched, not merely armed — and the mark
		// still has to hold: this is exactly the moment a route back to the article can re-read it.
		await act(async () => {
			await Promise.resolve();
			await Promise.resolve();
		});
		expect(settled()).toBe(false);

		await act(async () => {
			write.resolve();
			await write.promise;
		});
		expect(settled()).toBe(true);
	});

	test("a second edit while the first write is still in flight keeps the article pending until both land", async () => {
		const first = deferred();
		const { result } = setup();

		act(() => result.current.onContentChanged(() => first.promise));
		act(() => jest.advanceTimersByTime(DELAY_MS));

		const second = deferred();
		act(() => result.current.onContentChanged(() => second.promise));

		const settledAfterFirst = pendingWriteSettled();

		// The first write landing must not clear the mark out from under the second one, still
		// in flight — a reference count of one write settling is not the article settling.
		await act(async () => {
			first.resolve();
			await first.promise;
		});
		expect(settledAfterFirst()).toBe(false);

		act(() => jest.advanceTimersByTime(DELAY_MS));
		await act(async () => {
			second.resolve();
			await second.promise;
		});
		expect(settledAfterFirst()).toBe(true);
	});

	test("unmount flushes and the pending mark clears with it", async () => {
		const { result, unmount } = setup();

		act(() => result.current.onContentChanged(async () => {}));
		const settled = pendingWriteSettled();
		unmount();

		await act(async () => {
			await Promise.resolve();
		});

		expect(settled()).toBe(true);
	});

	// Both below observe first and assert last: a failed expectation must not leave a write in flight,
	// or its "save" hold outlives the test and fails the ones after it.

	test("a title edit keeps the article pending until the title write lands", async () => {
		const write = deferred();
		const { result } = setup();

		act(() => result.current.onTitleChanged(() => write.promise));
		const settled = pendingWriteSettled();
		act(() => jest.advanceTimersByTime(DELAY_MS));

		await act(async () => {
			await Promise.resolve();
			await Promise.resolve();
		});
		const settledWhileWriting = settled();

		await act(async () => {
			write.resolve();
			await write.promise;
		});

		expect(settledWhileWriting).toBe(false);
		expect(settled()).toBe(true);
	});

	test("switching away keeps the article pending until the title write queued behind the content lands", async () => {
		// autosave.spec.ts caught this one: a keystroke in the title arms both writes, the switch
		// flushes them content first, and the read coming back to the article serializes its props.
		// Let in once the content had landed, it took the old title.
		const content = deferred();
		const title = deferred();
		const { result, unmount } = setup();

		act(() => {
			result.current.onContentChanged(() => content.promise);
			result.current.onTitleChanged(() => title.promise);
		});
		const settled = pendingWriteSettled();
		unmount();

		await act(async () => {
			content.resolve();
			await content.promise;
		});
		const settledBetweenWrites = settled();

		await act(async () => {
			title.resolve();
			await title.promise;
		});

		expect(settledBetweenWrites).toBe(false);
		expect(settled()).toBe(true);
	});

	test("a rename between the edit and its write keeps the renamed article pending until the write lands", async () => {
		const write = deferred();
		const articleKey = { article: ARTICLE_PATH };
		const { result, rerender } = setup(articleKey);

		act(() => result.current.onContentChanged(() => write.promise));

		// The title blur renamed the article: the same editor and key, a new path. The write goes to that
		// path once the rename settles, and a route to it must not answer from the cache before the write.
		rerender({ articleKey, articlePath: "renamed.md", catalogName: CATALOG_NAME, delayMs: DELAY_MS });
		const renamedSettled = pendingWriteSettled("renamed.md");
		await act(async () => {
			jest.advanceTimersByTime(DELAY_MS);
			await Promise.resolve();
		});
		expect(renamedSettled()).toBe(false);

		await act(async () => {
			write.resolve();
			await write.promise;
		});
		expect(renamedSettled()).toBe(true);
	});
});

describe("useSaveArticle flushes instead of losing edits", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => {
		jest.runOnlyPendingTimers();
		jest.useRealTimers();
	});

	test("flush writes an edit whose debounce has not fired yet", async () => {
		const { result } = setup();
		const write = jest.fn(async () => {});

		act(() => result.current.onContentChanged(write));
		await act(async () => {
			await result.current.flush();
		});

		expect(write).toHaveBeenCalledTimes(1);
		expect(saveHolds()).toBe(0);
	});

	test("flush does not return until the write is done", async () => {
		const write = deferred();
		const { result } = setup();

		act(() => result.current.onContentChanged(() => write.promise));

		let settled = false;
		const flushed = result.current.flush().then(() => {
			settled = true;
		});

		await act(async () => {
			await Promise.resolve();
		});
		expect(settled).toBe(false);

		await act(async () => {
			write.resolve();
			await flushed;
		});
		expect(settled).toBe(true);
	});

	test("flush reports a failure that happened while nobody was waiting", async () => {
		const failure = new Error("network down");
		const { result } = setup();

		act(() => result.current.onContentChanged(() => Promise.reject(failure)));
		act(() => jest.advanceTimersByTime(DELAY_MS));
		await act(async () => {
			await Promise.resolve();
			await Promise.resolve();
		});

		// The write already failed and left inFlight — forceSave still has to report it.
		await act(async () => {
			await expect(result.current.flush()).rejects.toBe(failure);
		});
	});

	test("a reported failure is not raised twice", async () => {
		const { result } = setup();

		act(() => result.current.onContentChanged(() => Promise.reject(new Error("network down"))));
		act(() => jest.advanceTimersByTime(DELAY_MS));
		await act(async () => {
			await Promise.resolve();
			await Promise.resolve();
		});

		await act(async () => {
			await expect(result.current.flush()).rejects.toBeInstanceOf(Error);
		});
		await act(async () => {
			await expect(result.current.flush()).resolves.toBeUndefined();
		});
	});

	test("a failure reported by this flush is not raised by the next one", async () => {
		const { result } = setup();

		act(() => result.current.onContentChanged(() => Promise.reject(new Error("network down"))));

		// The first flush starts the write and receives its error itself.
		await act(async () => {
			await expect(result.current.flush()).rejects.toBeInstanceOf(Error);
		});
		await act(async () => {
			await expect(result.current.flush()).resolves.toBeUndefined();
		});
	});

	test("a remembered failure does not stop the flush from writing what is pending", async () => {
		const { result } = setup();
		const failing = () => Promise.reject(new Error("first write failed"));
		const next = jest.fn(async () => {});

		act(() => result.current.onContentChanged(failing));
		act(() => jest.advanceTimersByTime(DELAY_MS));
		await act(async () => {
			await Promise.resolve();
			await Promise.resolve();
		});

		// A new edit after a failure: flush must write it, not replay the old error.
		act(() => result.current.onContentChanged(next));
		await act(async () => {
			await expect(result.current.flush()).rejects.toBeInstanceOf(Error);
		});

		expect(next).toHaveBeenCalledTimes(1);
		expect(saveHolds()).toBe(0);
	});

	test("a write that fails next to a flushing one is not forgotten", async () => {
		const slow = deferred();
		const { result } = setup();

		// The first flush awaits the slow write A.
		act(() => result.current.onContentChanged(() => slow.promise));
		const flushed = result.current.flush();
		const seen = flushed.catch((error: Error) => error.message);

		// While it waits, write B fails next to it — nobody is awaiting that one.
		act(() => result.current.onTitleChanged(() => Promise.reject(new Error("B failed"))));
		act(() => jest.advanceTimersByTime(DELAY_MS));
		await act(async () => {
			await Promise.resolve();
			await Promise.resolve();
		});

		await act(async () => {
			slow.reject(new Error("A failed"));
			await expect(seen).resolves.toBe("A failed");
		});

		// A has been reported; B has to survive until the next forceSave.
		await act(async () => {
			await expect(result.current.flush()).rejects.toThrow("B failed");
		});
	});

	test("a failed rename is reported by the next flush", async () => {
		const failure = new Error("rename failed");
		const { result } = setup();

		act(() => result.current.queueTitleRename(() => Promise.reject(failure)));
		await act(async () => {
			await Promise.resolve();
			await Promise.resolve();
			await Promise.resolve();
		});

		await act(async () => {
			await expect(result.current.flush()).rejects.toBe(failure);
		});
	});

	test("flush rejects when the write fails", async () => {
		const failure = new Error("network down");
		const { result } = setup();

		act(() => result.current.onContentChanged(() => Promise.reject(failure)));

		await act(async () => {
			await expect(result.current.flush()).rejects.toBe(failure);
		});
		expect(saveHolds()).toBe(0);
	});

	test("flush waits for a write that is already in flight", async () => {
		const write = deferred();
		const { result } = setup();

		act(() => result.current.onContentChanged(() => write.promise));
		act(() => jest.advanceTimersByTime(DELAY_MS));

		let settled = false;
		const flushed = result.current.flush().then(() => {
			settled = true;
		});

		await act(async () => {
			await Promise.resolve();
		});
		expect(settled).toBe(false);

		await act(async () => {
			write.resolve();
			await flushed;
		});
		expect(settled).toBe(true);
	});

	test("flush writes the title too", async () => {
		const { result } = setup();
		const write = jest.fn(async () => {});

		act(() => result.current.onTitleChanged(write));
		await act(async () => {
			await result.current.flush();
		});

		expect(write).toHaveBeenCalledTimes(1);
		expect(saveHolds()).toBe(0);
	});

	test("switching the article writes what the debounce has not written yet", async () => {
		const { result, rerender } = setup();
		const write = jest.fn(async () => {});

		act(() => result.current.onContentChanged(write));
		rerender({
			articleKey: { article: "another.md" },
			articlePath: "another.md",
			catalogName: CATALOG_NAME,
			delayMs: DELAY_MS,
		});

		await act(async () => {
			await Promise.resolve();
		});

		expect(write).toHaveBeenCalledTimes(1);
	});

	test("unmount flushes and leaves no hold behind", async () => {
		const { result, unmount } = setup();
		const write = jest.fn(async () => {});

		act(() => result.current.onContentChanged(write));
		unmount();

		await act(async () => {
			await Promise.resolve();
		});

		expect(write).toHaveBeenCalledTimes(1);
		expect(saveHolds()).toBe(0);
	});
});

describe("useSaveArticle keeps writes of one article in order", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => {
		jest.runOnlyPendingTimers();
		jest.useRealTimers();
	});

	test("a later save waits for the one already in flight, so the newer content lands last", async () => {
		const { result } = setup();
		const landed: string[] = [];
		const first = deferred();
		const second = deferred();

		act(() =>
			result.current.onContentChanged(async () => {
				await first.promise;
				landed.push("first");
			}),
		);
		act(() => jest.advanceTimersByTime(DELAY_MS));

		act(() =>
			result.current.onContentChanged(async () => {
				await second.promise;
				landed.push("second");
			}),
		);
		act(() => jest.advanceTimersByTime(DELAY_MS));

		// The second write is released first. Without the queue it would land first too.
		await act(async () => {
			second.resolve();
			first.resolve();
		});

		expect(landed).toEqual(["first", "second"]);
	});

	test("the title write waits for the content write: both rewrite the same file", async () => {
		const { result } = setup();
		const landed: string[] = [];
		const content = deferred();

		act(() => {
			result.current.onContentChanged(async () => {
				await content.promise;
				landed.push("content");
			});
			result.current.onTitleChanged(async () => {
				landed.push("title");
			});
		});
		act(() => jest.advanceTimersByTime(DELAY_MS));

		// Exactly the case that lost an edit: different commands (`article/updateContent` and
		// `item/updateProps`) rewriting the same file, each with its own view of the article. While
		// content is in flight, the title write must not even start.
		expect(landed).toEqual([]);

		await act(async () => {
			content.resolve();
		});

		expect(landed).toEqual(["content", "title"]);
	});

	test("a rename queued on blur lands after the edits it follows", async () => {
		const { result } = setup();
		const landed: string[] = [];
		const content = deferred();

		act(() =>
			result.current.onContentChanged(async () => {
				await content.promise;
				landed.push("content");
			}),
		);
		act(() => jest.advanceTimersByTime(DELAY_MS));

		act(() =>
			result.current.queueTitleRename(async () => {
				landed.push("rename");
			}),
		);

		expect(landed).toEqual([]);

		await act(async () => {
			content.resolve();
		});

		expect(landed).toEqual(["content", "rename"]);
	});
});
