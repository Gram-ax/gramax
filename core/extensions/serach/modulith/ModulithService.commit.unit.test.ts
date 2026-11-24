// biome-ignore-all lint/style/useNamingConvention: the test drives private ModulithService members
import { ModulithService } from "./ModulithService";
import { SearchArticleParser } from "./parsing/SearchArticleParser";

type Internals = { _beginUpdate(): void; _debounceCommitClient(): void };

type Sap = Pick<SearchArticleParser, "withResourceParsingPaused">;

const createService = (
	localClient: { commit: () => Promise<void> },
	options: { sap?: Sap; pauseResourceParsingOnCommit?: boolean } = {},
) =>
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

	test("saves without waiting for attachments unless asked to", async () => {
		const localClient = { commit: jest.fn(async () => {}) };
		const sap = { withResourceParsingPaused: jest.fn((task) => task()) } as Sap;
		const service = createService(localClient, { sap });
		const internals = service as never as Internals;

		internals._beginUpdate();
		internals._debounceCommitClient();
		await jest.advanceTimersByTimeAsync(20 * 1000);

		expect(localClient.commit).toHaveBeenCalledTimes(1);
		expect(sap.withResourceParsingPaused).not.toHaveBeenCalled();
	});

	test("saves once the attachments being parsed are done when asked to", async () => {
		const localClient = { commit: jest.fn(async () => {}) };
		const sap = { withResourceParsingPaused: jest.fn((task) => task()) } as Sap;
		const service = createService(localClient, { sap, pauseResourceParsingOnCommit: true });
		const internals = service as never as Internals;

		internals._beginUpdate();
		internals._debounceCommitClient();
		await jest.advanceTimersByTimeAsync(20 * 1000);

		expect(localClient.commit).toHaveBeenCalledTimes(1);
		expect(sap.withResourceParsingPaused).toHaveBeenCalledTimes(1);
	});

	test("spaces out saves by how long they take, not by the wait for attachments before them", async () => {
		const localClient = { commit: jest.fn(() => new Promise<void>((resolve) => setTimeout(resolve, 1000))) };
		let parsingLeftMs = 60 * 1000;
		const sap: Sap = {
			withResourceParsingPaused: async (task) => {
				await new Promise((resolve) => setTimeout(resolve, parsingLeftMs));
				parsingLeftMs = 0;
				return await task();
			},
		};
		const service = createService(localClient, { sap, pauseResourceParsingOnCommit: true });
		const internals = service as never as Internals;

		internals._beginUpdate();
		internals._debounceCommitClient();
		await jest.advanceTimersByTimeAsync(20 * 1000);
		internals._debounceCommitClient();
		await jest.advanceTimersByTimeAsync(75 * 1000);

		expect(localClient.commit).toHaveBeenCalledTimes(2);
	});
});
