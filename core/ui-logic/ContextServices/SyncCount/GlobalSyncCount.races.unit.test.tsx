import type { SyncCounts } from "@app/commands/storage/getAllSyncCount";
import { selectUnpublishedCatalogLinks } from "@components/HomePage/unpublishedChanges/unpublishedChanges";
import AppBusy from "@core-ui/AppBusy";
import GitIndexService from "@core-ui/ContextServices/GitIndexService";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { act, render } from "@testing-library/react";
import GlobalSyncCountService, { type CatalogSyncValues, type GlobalSyncCountContext } from "./GlobalSyncCount";

type PendingRequest = { url: string; answer: (counts: SyncCounts) => Promise<void> };

const mockRequests: PendingRequest[] = [];
const mockApiUrlCreator = { current: {} };
const mockApp = { isReadOnly: false, workspace: { name: "docs", path: "/docs" } };

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => (url: { toString(): string }) =>
		new Promise((resolve) => {
			mockRequests.push({
				url: url.toString(),
				answer: async (counts) => resolve({ ok: true, status: 200, json: async () => counts }),
			});
		}),
}));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { notify: jest.fn() },
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const getCreator = () => {
		return mockApiUrlCreator.current;
	};
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: {
		get value() {
			return { conf: { isReadOnly: mockApp.isReadOnly } };
		},
	},
}));
jest.mock("@core-ui/ContextServices/SourceDataService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { value: [{ sourceType: "GitLab" }] },
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { current: () => mockApp.workspace, hasActive: () => true, workspaces: () => [mockApp.workspace] },
}));
jest.mock("@core-ui/ContextServices/CatalogFetchTimers", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { canFetch: () => false, setTimer: jest.fn() },
}));
jest.mock("@core-ui/ContextServices/GitIndexService", () => {
	const { createEventEmitter } = jest.requireActual("@core/Event/EventEmitter");
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	return { __esModule: true, default: { events: createEventEmitter() } };
});

const apiUrlCreatorFor = (catalogName: string | null, articlePath: string | null = null) => {
	const { default: Url } = jest.requireActual("@core-ui/ApiServices/Types/Url");
	return {
		catalogName,
		articlePath,
		getAllSyncCountUrl: (fetch: boolean, reset: boolean) =>
			Url.fromBasePath("/api/storage/getAllSyncCount", "", { fetch: `${fetch}`, resetSyncCount: `${reset}` }),
	};
};

const counted = (changed: number): CatalogSyncValues[string] => ({
	pull: 0,
	push: 0,
	changed,
	hasChanges: changed > 0,
});

const link = { name: "edited" } as CatalogLink;

let context: GlobalSyncCountContext;
const Capture = () => {
	context = GlobalSyncCountService.context();
	return null;
};

const app = () => (
	<GlobalSyncCountService.Provider>
		<Capture />
	</GlobalSyncCountService.Provider>
);

const inSection = () => selectUnpublishedCatalogLinks([link], context.syncCounts).length === 1;

const networked = (request: PendingRequest) => request.url.includes("fetch=true");

const flush = () => act(async () => void (await jest.advanceTimersByTimeAsync(0)));

describe("Home page unpublished changes counts", () => {
	beforeEach(() => {
		jest.useFakeTimers();
		localStorage.clear();
		mockRequests.length = 0;
		mockApp.isReadOnly = false;
		mockApp.workspace = { name: "docs", path: "/docs" };
		mockApiUrlCreator.current = apiUrlCreatorFor(null);
	});

	afterEach(() => {
		jest.clearAllTimers();
		jest.useRealTimers();
	});

	const openApp = async (firstAnswer: SyncCounts = { edited: counted(0) }) => {
		const view = render(app());
		await flush();
		await act(async () => {
			await mockRequests[0].answer(firstAnswer);
		});
		return view;
	};

	const navigate = async (view: ReturnType<typeof render>, catalogName: string | null, articlePath?: string) => {
		mockApiUrlCreator.current = apiUrlCreatorFor(catalogName, articlePath);
		view.rerender(app());
		await flush();
	};

	test("every page counts locally at once and over the network once it has stayed open a while", async () => {
		const view = await openApp();

		await navigate(view, "edited", "edited/a.md");
		await navigate(view, "edited", "edited/b.md");
		await act(async () => {
			await mockRequests[1].answer({ edited: counted(0) });
		});
		await act(async () => {
			await mockRequests[2].answer({ edited: counted(0) });
		});
		await act(async () => void (await jest.advanceTimersByTimeAsync(5000)));

		expect(mockRequests.slice(1).map(networked)).toEqual([false, false, true]);
	});

	test("asks one request at a time, so the later answer is the one that stays", async () => {
		await openApp();

		await act(async () => {
			void context.fetchSyncCounts(true);
			void context.fetchSyncCounts(false);
		});
		expect(mockRequests.slice(1).map(networked)).toEqual([true]);

		await act(async () => {
			await mockRequests[1].answer({ edited: counted(0) });
		});
		expect(mockRequests.slice(2).map(networked)).toEqual([false]);

		await act(async () => {
			await mockRequests[2].answer({ edited: counted(2) });
		});
		expect(inSection()).toBe(true);
	});

	test.each([
		["index", "pull"],
		["index", "push"],
		["undefined", "pull"],
		["undefined", "push"],
	])("a no-op %s update does not discard the new %s count", async (update, counter) => {
		await openApp();
		await act(async () => void context.fetchSyncCounts(true));

		act(() => {
			if (update === "index") {
				GitIndexService.events.emitSync("index-changed", { catalogName: "edited", changed: 0 });
			} else {
				context.updateSyncCount("edited", () => undefined);
			}
		});

		const incoming = { ...counted(0), [counter]: 1, hasChanges: true };
		await act(async () => {
			await mockRequests[1].answer({ edited: incoming });
		});

		expect(context.syncCounts.edited).toEqual(incoming);
		expect(inSection()).toBe(counter === "push");
	});

	test("a count taken before an edit does not undo the edit", async () => {
		await openApp();

		await act(async () => void context.fetchSyncCounts(true));
		const countedBeforeTheEdit = mockRequests[1];

		act(() => GitIndexService.events.emitSync("index-changed", { catalogName: "edited", changed: 1 }));
		expect(inSection()).toBe(true);

		await act(async () => {
			await countedBeforeTheEdit.answer({ edited: counted(0) });
		});

		expect(inSection()).toBe(true);
	});

	test("a catalog counted after the edit takes the new count", async () => {
		await openApp();
		act(() => GitIndexService.events.emitSync("index-changed", { catalogName: "edited", changed: 1 }));

		await act(async () => void context.fetchSyncCounts(false));
		await act(async () => {
			await mockRequests[1].answer({ edited: counted(0) });
		});

		expect(inSection()).toBe(false);
	});

	test("leaving a catalog recounts only after its last article save lands", async () => {
		const view = await openApp();
		await navigate(view, "edited", "edited/a.md");
		await act(async () => {
			await mockRequests[1].answer({ edited: counted(0) });
		});
		const save = AppBusy.hold("save");

		await navigate(view, null);
		const askedDuringSave = mockRequests.length - 2;

		save.release();
		await flush();

		expect(askedDuringSave).toBe(0);
		expect(mockRequests.slice(2).map(networked)).toEqual([false]);
	});

	test("a catalog held by a pull keeps the count the client has", async () => {
		await openApp({ edited: counted(2) });

		await act(async () => void context.fetchSyncCounts(false));
		await act(async () => {
			await mockRequests[1].answer({ edited: { ...counted(0), held: true } });
		});

		expect(context.syncCounts.edited).toEqual(counted(2));
	});

	test("a held catalog the client has no count for takes the older one, or stays out", async () => {
		await openApp({ edited: { ...counted(2), held: true }, other: { held: true } });

		expect(context.syncCounts).toEqual({ edited: counted(2) });
	});

	test("a catalog missing from the answer leaves the counts", async () => {
		await openApp({ edited: counted(2), other: counted(1) });

		await act(async () => void context.fetchSyncCounts(false));
		await act(async () => {
			await mockRequests[1].answer({ edited: counted(2) });
		});

		expect(Object.keys(context.syncCounts)).toEqual(["edited"]);
	});

	test("the counts of the last launch show before the first answer, without their errors", async () => {
		const view = await openApp({ edited: { ...counted(2), errorMessage: "Storage not connected" } });
		view.unmount();
		mockRequests.length = 0;

		render(app());

		expect(context.syncCounts).toEqual({ edited: counted(2) });
		expect(inSection()).toBe(true);
	});

	test("asks for the local counts at once and over the network once the app has painted", async () => {
		await openApp();
		expect(mockRequests.map(networked)).toEqual([false]);

		await act(async () => void (await jest.advanceTimersByTimeAsync(5000)));

		expect(mockRequests.map(networked)).toEqual([false, true]);
	});

	test("asks made while a count runs collapse into one, networked if any was", async () => {
		await openApp();

		await act(async () => {
			void context.fetchSyncCounts(false);
			void context.fetchSyncCounts(false);
			void context.fetchSyncCounts(true);
			void context.fetchSyncCounts(false);
		});
		await act(async () => {
			await mockRequests[1].answer({ edited: counted(0) });
		});

		expect(mockRequests.slice(1).map(networked)).toEqual([false, true]);
	});

	test("recounts locally when the window comes back after a while", async () => {
		await openApp();

		await act(async () => void (await jest.advanceTimersByTimeAsync(6000)));
		await act(async () => {
			await mockRequests[1].answer({ edited: counted(0) });
		});
		const before = mockRequests.length;
		await act(async () => void window.dispatchEvent(new Event("focus")));

		expect(mockRequests.slice(before).map(networked)).toEqual([false]);
	});

	test("another workspace shows its own counts and drops an answer asked for the one left", async () => {
		const view = await openApp({ edited: counted(2) });
		await act(async () => void context.fetchSyncCounts(false));
		const askedForDocs = mockRequests[1];

		mockApp.workspace = { name: "other", path: "/other" };
		view.rerender(app());
		expect(context.syncCounts).toEqual({});

		await act(async () => {
			await askedForDocs.answer({ edited: counted(5) });
		});
		expect(context.syncCounts).toEqual({});

		mockApp.workspace = { name: "docs", path: "/docs" };
		view.rerender(app());
		expect(context.syncCounts).toEqual({ edited: counted(2) });
	});

	test("a read-only app, as a portal, neither asks for counts nor shows cached ones", async () => {
		const view = await openApp({ edited: counted(2) });
		view.unmount();
		mockRequests.length = 0;
		mockApp.isReadOnly = true;

		render(app());
		await act(async () => {
			await jest.advanceTimersByTimeAsync(5000);
			await context.fetchSyncCounts(true);
		});

		expect(mockRequests).toEqual([]);
		expect(context.syncCounts).toEqual({});
	});
});
