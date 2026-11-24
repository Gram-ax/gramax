import { RwLock, RwLockContainer } from "@core/utils/rwlock";

describe("RwLock hand-over", () => {
	const attemptBetweenReleaseAndWake = async (queueWaiter: (store: RwLockContainer<string>) => Promise<unknown>) => {
		const lock = new RwLock();
		const store = new RwLockContainer("initial", lock);
		const free = await lock.write();
		const waiter = queueWaiter(store);

		let attempt: Promise<boolean>;
		queueMicrotask(() => {
			attempt = store.tryWrite(() => "intruder");
		});
		free();
		await waiter;

		return { attempt: await attempt, store };
	};

	test("a writer woken from the queue owns the lock before it resumes", async () => {
		const { attempt, store } = await attemptBetweenReleaseAndWake((store) => store.write(() => "woken writer"));

		expect(attempt).toBe(false);
		expect(await store.read()).toBe("woken writer");
	});

	test("readers woken from the queue own the lock before they resume", async () => {
		const { attempt, store } = await attemptBetweenReleaseAndWake((store) => store.read());

		expect(attempt).toBe(false);
		expect(await store.read()).toBe("initial");
	});

	test("a free lock still takes a write right away", async () => {
		const store = RwLock.store("initial");

		expect(await store.tryWrite(() => "written")).toBe(true);
		expect(await store.read()).toBe("written");
	});

	test("peek reads without a lock, but not over a writer", async () => {
		const lock = new RwLock();
		const store = new RwLockContainer("initial", lock);
		const reading = store.read(() => store.peek());

		expect(await reading).toBe("initial");

		const free = await lock.write();
		expect(store.peek()).toBeUndefined();
		free();
		expect(store.peek()).toBe("initial");
	});
});
