/** biome-ignore-all lint/style/useNamingConvention: jest module mocks need __esModule */

import { type RenameMove, trackRenameInFlight } from "@core-ui/utils/renameInFlight";
import { renderHook, waitFor } from "@testing-library/react";

let mockEmitFsEvents: (payload: { id: number; events: unknown[] }) => void;
const mockPushPath = jest.fn();
const mockFetchFsEvents = jest.fn();

jest.mock("@tauri-apps/api/webviewWindow", () => ({
	getCurrentWebviewWindow: () => ({
		listen: async (_event: string, handler: (ev: { payload: unknown }) => void) => {
			mockEmitFsEvents = (payload) => handler({ payload });
			return () => {};
		},
	}),
}));
jest.mock("@ext/workspace/workspaceWatcher", () => ({ getCurrentWatcherId: () => 1 }));
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => ({ isTauri: true }) }));
jest.mock("@core-ui/hooks/useApi", () => ({ useApiEvent: () => {} }));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	__esModule: true,
	default: { value: { workspace: { current: "workspace" } } },
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = { handleFsEvents: () => "/api/fs/handleEvents" };
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@core-ui/ApiServices/FetchService", () => ({
	__esModule: true,
	default: { fetch: (...args: unknown[]) => mockFetchFsEvents(...args) },
}));
jest.mock("@core-ui/cache/ClientCache", () => ({ clientCache: { clear: () => {} } }));
jest.mock("@components/Article/ArticleUpdater/ArticleUpdaterService", () => ({
	__esModule: true,
	default: { update: () => {} },
}));
let mockArticlePath = "notes/section/gone.md";
const mockStorageId = "workspace-a";
jest.mock("@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider", () => ({
	useArticlePropsStore: (select: (state: unknown) => unknown) =>
		select({ data: { ref: { path: mockArticlePath, storageId: mockStorageId } } }),
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (select: (state: unknown) => unknown) => select({ data: { name: "notes" } }),
}));
jest.mock("@core-ui/stores/ItemLinksStore/ItemLinksStore.provider", () => ({
	useItemLinksStore: (select: (state: unknown) => unknown) =>
		select({ setItemLinks: () => {}, patchItemProps: () => {} }),
}));
// The router is a snapshot of the render that made it: `pushPath` changes the address, not its `path`.
jest.mock("@core/Api/useRouter", () => ({
	useRouter: () => ({ path: "/notes/section/gone", pushPath: mockPushPath }),
}));

import useFsEventsWatcher from "@ext/Watchers/useFsEventsWatcher";

const respondWith = (currentArticleRedirectTo: string | null) => ({
	ok: true,
	json: async () => ({ changedArticles: [], navChanged: true, itemLinks: null, currentArticleRedirectTo }),
});

describe("useFsEventsWatcher", () => {
	beforeEach(() => {
		mockPushPath.mockReset();
		mockFetchFsEvents.mockReset();
		mockArticlePath = "notes/section/gone.md";
		window.history.replaceState(null, "", "/notes/section/gone");
	});

	it("leaves the reader where the app has just taken them while the watcher answer was on its way", async () => {
		mockFetchFsEvents.mockImplementation(async () => {
			window.history.pushState(null, "", "/notes/section/above");
			return respondWith("/notes/keep");
		});
		renderHook(() => useFsEventsWatcher());
		await waitFor(() => expect(mockEmitFsEvents).toBeDefined());

		mockEmitFsEvents({ id: 1, events: [{ relPath: "notes/section/gone.md", kind: { type: "removed" } }] });

		await waitFor(() => expect(mockFetchFsEvents).toHaveBeenCalled());
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(mockPushPath).not.toHaveBeenCalled();
	});

	it("leaves the reader on the article the app opened before the watcher events came, while it still loads", async () => {
		mockFetchFsEvents.mockResolvedValue(respondWith("/notes/section"));
		renderHook(() => useFsEventsWatcher());
		await waitFor(() => expect(mockEmitFsEvents).toBeDefined());

		// The delete has settled and opened the sibling above; the open article in the store is still the deleted one.
		window.history.pushState(null, "", "/notes/section/above");
		mockEmitFsEvents({ id: 1, events: [{ relPath: "notes/section/gone.md", kind: { type: "removed" } }] });

		await waitFor(() => expect(mockFetchFsEvents).toHaveBeenCalled());
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(mockPushPath).not.toHaveBeenCalled();
	});

	it("leaves the reader on the article the app opened and fully loaded while the watcher answer was on its way", async () => {
		let release: (value: unknown) => void = () => {};
		mockFetchFsEvents.mockImplementation(
			() =>
				new Promise((resolve) => {
					release = resolve;
				}),
		);
		const { rerender } = renderHook(() => useFsEventsWatcher());
		await waitFor(() => expect(mockEmitFsEvents).toBeDefined());

		mockEmitFsEvents({ id: 1, events: [{ relPath: "notes/section/gone.md", kind: { type: "removed" } }] });
		await waitFor(() => expect(mockFetchFsEvents).toHaveBeenCalled());

		// The delete has settled and opened the sibling above, which finished loading before the watcher answered.
		window.history.pushState(null, "", "/notes/section/above");
		mockArticlePath = "notes/section/above.md";
		rerender();

		release(respondWith("/notes/section"));
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(mockPushPath).not.toHaveBeenCalled();
	});

	it("moves the reader off an article that vanished while nothing else moved them", async () => {
		mockFetchFsEvents.mockResolvedValue(respondWith("/notes/section"));
		renderHook(() => useFsEventsWatcher());
		await waitFor(() => expect(mockEmitFsEvents).toBeDefined());

		mockEmitFsEvents({ id: 1, events: [{ relPath: "notes/section/gone.md", kind: { type: "removed" } }] });

		await waitFor(() =>
			expect(mockPushPath).toHaveBeenCalledWith("/notes/section", undefined, { keepSticky: true }),
		);
	});

	it("leaves navigation to the editor when filesystem events arrive during its rename", async () => {
		const from = mockArticlePath;
		const to = "notes/section/renamed.md";
		const rename = Promise.withResolvers<RenameMove>();
		trackRenameInFlight({ path: from, storageId: mockStorageId }, rename.promise);
		mockFetchFsEvents
			.mockResolvedValueOnce(respondWith("/notes/section/gone"))
			.mockImplementationOnce(async (_url, body: string) =>
				respondWith(JSON.parse(body).currentPath === from ? "/notes/section/renamed" : null),
			);
		const { rerender } = renderHook(() => useFsEventsWatcher());

		mockEmitFsEvents({ id: 1, events: [{ relPath: to, kind: { type: "renamed", from } }] });
		await waitFor(() => expect(mockFetchFsEvents).toHaveBeenCalledTimes(1));
		mockEmitFsEvents({
			id: 1,
			events: [
				{ relPath: to, kind: { type: "created" } },
				{ relPath: to, kind: { type: "modified" } },
			],
		});
		const redirectsBeforeEditor = mockPushPath.mock.calls.length;

		// The editor applies the successful response and changes the address before its rename settles.
		window.history.replaceState(null, "", "/notes/section/renamed");
		mockArticlePath = to;
		rerender();
		rename.resolve({ from, to });

		await waitFor(() => expect(mockFetchFsEvents).toHaveBeenCalledTimes(2));
		expect(redirectsBeforeEditor).toBe(0);
		expect(mockPushPath).not.toHaveBeenCalled();
	});

	it("follows an external move while another workspace's editor rename is pending", async () => {
		const rename = Promise.withResolvers<RenameMove>();
		const from = mockArticlePath;
		const to = "notes/section/renamed.md";
		trackRenameInFlight({ path: from, storageId: "workspace-b" }, rename.promise);
		mockFetchFsEvents.mockResolvedValue(respondWith("/notes/section/renamed"));
		renderHook(() => useFsEventsWatcher());

		try {
			mockEmitFsEvents({ id: 1, events: [{ relPath: to, kind: { type: "renamed", from } }] });
			await waitFor(() =>
				expect(mockPushPath).toHaveBeenCalledWith("/notes/section/renamed", undefined, { keepSticky: true }),
			);
		} finally {
			rename.resolve({ from, to });
		}
	});

	it("rechecks the destination after an unsuccessful editor rename", async () => {
		const rename = Promise.withResolvers<RenameMove | undefined>();
		const from = mockArticlePath;
		trackRenameInFlight({ path: from, storageId: mockStorageId }, rename.promise);
		mockFetchFsEvents
			.mockResolvedValueOnce(respondWith("/notes/stale"))
			.mockResolvedValueOnce(respondWith("/notes/section"));
		renderHook(() => useFsEventsWatcher());

		mockEmitFsEvents({ id: 1, events: [{ relPath: from, kind: { type: "removed" } }] });
		await waitFor(() => expect(mockFetchFsEvents).toHaveBeenCalledTimes(1));
		rename.resolve(undefined);

		await waitFor(() =>
			expect(mockPushPath).toHaveBeenCalledWith("/notes/section", undefined, { keepSticky: true }),
		);
		expect(mockPushPath).toHaveBeenCalledTimes(1);
		expect(JSON.parse(mockFetchFsEvents.mock.calls[1][1])).toMatchObject({
			currentPath: from,
			redirectOnly: true,
		});
	});
});
