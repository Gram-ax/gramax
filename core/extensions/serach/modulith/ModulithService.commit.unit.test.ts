// biome-ignore-all lint/style/useNamingConvention: the test drives private ModulithService members
import { ModulithService } from "./ModulithService";
import { SearchArticleParser } from "./parsing/SearchArticleParser";

type Internals = { _beginUpdate(): void; _debounceCommitClient(): void };

const createService = (localClient: { commit: () => Promise<void> }, options: object = {}) =>
	new ModulithService({
		localClient,
		sap: new SearchArticleParser({} as never),
		builtCatalogs: { prepareSave: () => async () => {} },
		...options,
	} as never);

describe("Search index saving", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	test("saves an indexing run to disk while it is still going", async () => {
		const localClient = { commit: jest.fn(async () => {}) };
		const service = createService(localClient);
		const internals = service as never as Internals;

		internals._beginUpdate();
		internals._debounceCommitClient();
		await jest.advanceTimersByTimeAsync(20 * 1000);

		expect(localClient.commit).toHaveBeenCalledTimes(1);
	});

	test("keeps saving an indexing run when the index changes while it is being saved", async () => {
		const finishCommits: (() => void)[] = [];
		const localClient = { commit: jest.fn(() => new Promise<void>((resolve) => finishCommits.push(resolve))) };
		const service = createService(localClient);
		const internals = service as never as Internals;

		internals._beginUpdate();
		internals._debounceCommitClient();
		await jest.advanceTimersByTimeAsync(15 * 1000);
		internals._debounceCommitClient();
		finishCommits[0]();
		await jest.advanceTimersByTimeAsync(15 * 1000);

		expect(localClient.commit).toHaveBeenCalledTimes(2);
	});

	test("spaces out saves that take long", async () => {
		const localClient = { commit: jest.fn(() => new Promise<void>((resolve) => setTimeout(resolve, 10 * 1000))) };
		const service = createService(localClient);
		const internals = service as never as Internals;

		internals._beginUpdate();
		internals._debounceCommitClient();
		await jest.advanceTimersByTimeAsync(25 * 1000);
		internals._debounceCommitClient();
		await jest.advanceTimersByTimeAsync(99 * 1000);

		expect(localClient.commit).toHaveBeenCalledTimes(1);

		await jest.advanceTimersByTimeAsync(2 * 1000);

		expect(localClient.commit).toHaveBeenCalledTimes(2);
	});

	test("finishes a pending save before terminating the index client", async () => {
		let finishCommit = () => {};
		const pendingCommit = new Promise<void>((resolve) => (finishCommit = resolve));
		const localClient = { commit: jest.fn(() => pendingCommit), terminate: jest.fn(async () => {}) };
		const service = createService(localClient);
		const internals = service as never as Internals;

		internals._beginUpdate();
		internals._debounceCommitClient();
		await jest.advanceTimersByTimeAsync(15 * 1000);
		internals._debounceCommitClient();
		const termination = service.terminate();
		try {
			await Promise.resolve();
			await Promise.resolve();
			expect(localClient.terminate).not.toHaveBeenCalled();
		} finally {
			finishCommit();
			await termination;
		}
		expect(localClient.terminate).toHaveBeenCalledTimes(1);
		expect(jest.getTimerCount()).toBe(0);
	});

	test("terminates the index client when the pending save fails", async () => {
		let failCommit = (_: Error) => {};
		const failingCommit = new Promise<void>((_, reject) => (failCommit = reject));
		const localClient = {
			commit: jest.fn().mockReturnValueOnce(failingCommit).mockResolvedValue(undefined),
			terminate: jest.fn(async () => {}),
		};
		const service = createService(localClient);
		const internals = service as never as Internals;

		internals._beginUpdate();
		internals._debounceCommitClient();
		await jest.advanceTimersByTimeAsync(15 * 1000);
		internals._debounceCommitClient();
		const termination = service.terminate();
		failCommit(new Error("disk full"));

		await expect(termination).rejects.toThrow("disk full");
		expect(localClient.terminate).toHaveBeenCalledTimes(1);
		expect(jest.getTimerCount()).toBe(0);
	});
});
