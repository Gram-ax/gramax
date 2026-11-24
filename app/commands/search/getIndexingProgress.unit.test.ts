import getIndexingProgress from "./getIndexingProgress";

const streamWith = async (versions: number[], progress: object[] = [{ type: "done" }]) => {
	let calls = 0;
	const searcher = {
		progress: async function* () {
			yield* progress;
		},
		indexVersion: async () => versions[Math.min(calls++, versions.length - 1)],
	};
	Reflect.set(getIndexingProgress, "_app", { searcherManager: { getSearcher: () => searcher } });
	const controller = new AbortController();
	const { iterator } = await getIndexingProgress.do({ signal: controller.signal });
	return { iterator, controller };
};

describe("Indexing progress stream", () => {
	afterEach(() => jest.useRealTimers());

	test("announces an index update once after the version grows", async () => {
		jest.useFakeTimers();
		const { iterator } = await streamWith([0, 1]);

		expect((await iterator.next()).value).toBe('{"type":"done"}\n');
		expect((await iterator.next()).value).toBe('{"type":"updated","version":1}\n');
		const next = iterator.next();
		await jest.advanceTimersByTimeAsync(1000);

		expect((await next).value).toBe('{"type":"done"}\n');
		await iterator.return(undefined);
	});

	test("announces nothing while the version stays the same", async () => {
		jest.useFakeTimers();
		const { iterator } = await streamWith([0, 0, 0]);

		expect((await iterator.next()).value).toBe('{"type":"done"}\n');
		const next = iterator.next();
		await jest.advanceTimersByTimeAsync(1000);

		expect((await next).value).toBe('{"type":"done"}\n');
		await iterator.return(undefined);
	});

	test("looks again soon after it opens, so a build that registers just after shows from the start", async () => {
		jest.useFakeTimers();
		let looks = 0;
		const searcher = {
			progress: async function* () {
				yield looks++ === 0 ? { type: "done" } : { type: "progress", progress: 0.1 };
			},
			indexVersion: async () => 0,
		};
		Reflect.set(getIndexingProgress, "_app", { searcherManager: { getSearcher: () => searcher } });
		const { iterator } = await getIndexingProgress.do({ signal: new AbortController().signal });

		expect((await iterator.next()).value).toBe('{"type":"done"}\n');
		const next = iterator.next();
		await jest.advanceTimersByTimeAsync(100);

		expect((await next).value).toBe('{"type":"progress","progress":0.1}\n');
		await iterator.return(undefined);
	});

	test("settles to a look a second once it has been open a while", async () => {
		jest.useFakeTimers();
		const { iterator } = await streamWith([0]);
		await iterator.next();
		for (let elapsed = 0; elapsed < 3000; elapsed += 100) {
			const look = iterator.next();
			await jest.advanceTimersByTimeAsync(100);
			await look;
		}

		let looked = false;
		void iterator.next().then(() => {
			looked = true;
		});
		await jest.advanceTimersByTimeAsync(500);
		expect(looked).toBe(false);
		await jest.advanceTimersByTimeAsync(500);
		expect(looked).toBe(true);
		await iterator.return(undefined);
	});

	test("announces an update made while a first build of another catalog is still in progress", async () => {
		const { iterator } = await streamWith(
			[0, 0, 1],
			[{ type: "progress", progress: 0.2 }, { type: "progress", progress: 0.4 }, { type: "done" }],
		);

		expect((await iterator.next()).value).toBe('{"type":"progress","progress":0.2}\n');
		expect((await iterator.next()).value).toBe('{"type":"progress","progress":0.4}\n');
		expect((await iterator.next()).value).toBe('{"type":"updated","version":1}\n');
		await iterator.return(undefined);
	});
});
