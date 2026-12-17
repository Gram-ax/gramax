import FetchService from "@core-ui/ApiServices/FetchService";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { Subscriber, SubscriptionSettings } from "./types";
import { useObjectSubscriptionDraft } from "./useObjectSubscriptionDraft";
import { useSubscriptionSettings } from "./useSubscriptionSettings";

const mockApi = { subscriptionSettings: (_path: string, operation = "state") => `/subscriptions/${operation}` };
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => mockApi,
}));
jest.mock("@core-ui/ApiServices/FetchService", () => ({ fetch: jest.fn() }));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({ notify: jest.fn() }));

const self: Subscriber = { kind: "user", value: "owner@bank.ru", name: "Owner", isSelf: true };
const colleague: Subscriber = { kind: "user", value: "colleague@bank.ru", name: "Colleague" };
const group: Subscriber = { kind: "group", value: "operators", name: "Operators" };
const settings: SubscriptionSettings = {
	target: { resourceId: "bank/cards", path: "cards.md", nodeKind: "article", title: "Cards" },
	hasChildren: false,
	mainBranch: "master",
	currentBranch: "master",
	enabled: true,
	includeComments: true,
	via: [],
	subscribers: [self, group, colleague],
	canManage: true,
	legacyImported: true,
};
const mockFetch = FetchService.fetch as jest.Mock;
const response = (value: unknown) => ({ ok: true, json: async () => value });

beforeEach(() => {
	jest.clearAllMocks();
	mockFetch.mockReset();
	mockFetch.mockResolvedValue(response(settings));
});

const deferred = <T>() => {
	let resolve: (value: T) => void;
	let reject: (error: Error) => void;
	const promise = new Promise<T>((yes, no) => {
		resolve = yes;
		reject = no;
	});
	return { promise, resolve, reject };
};

test("an older preview cannot restore recipients removed by a later edit", async () => {
	const { result } = renderHook(() => useSubscriptionSettings("cards.md"));
	await waitFor(() => expect(result.current.loading).toBe(false));
	const old = deferred<ReturnType<typeof response>>();
	mockFetch.mockReturnValueOnce(old.promise);
	let pending: Promise<void>;
	act(() => {
		pending = result.current.preview([group, colleague]);
	});
	mockFetch.mockResolvedValueOnce(response([group]));
	await act(async () => result.current.preview([group]));
	await act(async () => {
		old.resolve(response([group, colleague]));
		await pending;
	});
	expect(result.current.selection.subscribers).toEqual([group]);
});

test("a pending preview keeps personal switches changed while it was in flight", async () => {
	const { result } = renderHook(() => useSubscriptionSettings("cards.md"));
	await waitFor(() => expect(result.current.loading).toBe(false));
	const request = deferred<ReturnType<typeof response>>();
	mockFetch.mockReturnValueOnce(request.promise);
	let pending: Promise<void>;
	act(() => {
		pending = result.current.preview([group]);
	});
	act(() =>
		result.current.setSelection((previous) => ({
			...previous,
			enabled: false,
			includeComments: false,
		})),
	);
	await act(async () => {
		request.resolve(response([self, group]));
		await pending;
	});
	expect(result.current.selection).toMatchObject({
		enabled: false,
		includeComments: false,
		subscribers: [group],
	});
});

test("a failed load ends loading and retry retrieves the settings", async () => {
	mockFetch.mockResolvedValueOnce({ ok: false });
	const { result } = renderHook(() => useSubscriptionSettings("cards.md"));
	await waitFor(() => expect(result.current.loading).toBe(false));
	expect(result.current.settings).toBeNull();
	act(() => result.current.retry());
	await waitFor(() => expect(result.current.settings?.target.title).toBe("Cards"));
});

test("a connection error stays in the settings pane", async () => {
	mockFetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));
	const { result } = renderHook(() => useSubscriptionSettings("cards.md"));
	await waitFor(() => expect(result.current.loadFailed).toBe(true));
	expect(ErrorConfirmService.notify).not.toHaveBeenCalled();
});

test("a reader's save payload contains no recipients", async () => {
	mockFetch.mockResolvedValueOnce(response({ ...settings, canManage: false, subscribers: [] }));
	const { result } = renderHook(() => useSubscriptionSettings("cards.md"));
	await waitFor(() => expect(result.current.loading).toBe(false));
	await act(async () => {
		await result.current.save();
	});
	expect(JSON.parse(mockFetch.mock.calls.at(-1)[1])).toEqual({
		enabled: true,
		includeComments: true,
	});
});

test("saving article settings never sends a per-subscription channel", async () => {
	mockFetch.mockResolvedValueOnce(response({ ...settings, mailConfigured: true }));
	const { result } = renderHook(() => useSubscriptionSettings("cards.md"));
	await waitFor(() => expect(result.current.loading).toBe(false));
	await act(async () => {
		await result.current.save();
	});
	expect(JSON.parse(mockFetch.mock.calls.at(-1)[1])).not.toHaveProperty("channel");
});

test("a refused save keeps the draft and releases the saving state", async () => {
	const { result } = renderHook(() => useSubscriptionSettings("cards.md"));
	await waitFor(() => expect(result.current.loading).toBe(false));
	const draft = result.current.selection;
	mockFetch.mockResolvedValueOnce({ ok: false });
	await act(async () => {
		expect(await result.current.save()).toBe(false);
	});
	expect(result.current.saving).toBe(false);
	expect(result.current.selection).toEqual(draft);
});

test("a transport failure releases saving without replacing the draft", async () => {
	const { result } = renderHook(() => useSubscriptionSettings("cards.md"));
	await waitFor(() => expect(result.current.loading).toBe(false));
	const draft = result.current.selection;
	mockFetch.mockRejectedValueOnce(new Error("Offline"));
	await act(async () => {
		await expect(result.current.save()).rejects.toThrow("Offline");
	});
	expect(result.current.saving).toBe(false);
	expect(result.current.selection).toEqual(draft);
});

test("another article ignores an old load that arrives after navigation", async () => {
	const old = deferred<ReturnType<typeof response>>();
	mockFetch.mockReturnValueOnce(old.promise);
	const { result, rerender } = renderHook(({ path }) => useSubscriptionSettings(path), {
		initialProps: { path: "old.md" },
	});
	mockFetch.mockResolvedValueOnce(response({ ...settings, target: { ...settings.target, title: "New" } }));
	rerender({ path: "new.md" });
	await waitFor(() => expect(result.current.settings?.target.title).toBe("New"));
	await act(async () => {
		old.resolve(response(settings));
		await old.promise;
	});
	expect(result.current.settings.target.title).toBe("New");
});

test("a failed preview reports the error and retains the user's current recipients", async () => {
	const { result } = renderHook(() => useSubscriptionSettings("cards.md"));
	await waitFor(() => expect(result.current.loading).toBe(false));
	mockFetch.mockRejectedValueOnce(new Error("Offline"));
	await act(async () => result.current.preview([colleague]));
	expect(result.current.selection.subscribers).toEqual([colleague]);
	expect(ErrorConfirmService.notify).toHaveBeenCalledTimes(1);
});

test("saving remains exclusive while its response is pending", async () => {
	const { result } = renderHook(() => useSubscriptionSettings("cards.md"));
	await waitFor(() => expect(result.current.loading).toBe(false));
	const request = deferred<ReturnType<typeof response>>();
	mockFetch.mockReturnValueOnce(request.promise);
	let pending: Promise<boolean>;
	act(() => {
		pending = result.current.save();
	});
	expect(result.current.saving).toBe(true);
	expect(await result.current.save()).toBe(false);
	await act(async () => {
		request.resolve(response(settings));
		await pending;
	});
	expect(result.current.saving).toBe(false);
	expect(mockFetch.mock.calls.filter(([url]) => url === "/subscriptions/save")).toHaveLength(1);
});

test("own subscription stays separate from assigned subscribers and from search", async () => {
	const { result } = renderHook(() => useSubscriptionSettings("cards.md"));
	await waitFor(() => expect(result.current.loading).toBe(false));
	expect(result.current.selection.subscribers).toEqual([group, colleague]);
	mockFetch.mockResolvedValueOnce(
		response([
			{ ...self, hasAccess: true },
			{ ...colleague, hasAccess: true },
		]),
	);
	expect(await result.current.search("", "user")).toEqual([{ ...colleague, hasAccess: true }]);
});

test("off/on and recipient preview preserve other subscribers; saving uses the personal switch", async () => {
	const { result } = renderHook(() => useSubscriptionSettings("cards.md"));
	await waitFor(() => expect(result.current.loading).toBe(false));
	act(() => result.current.setSelection((previous) => ({ ...previous, enabled: false })));
	mockFetch.mockResolvedValueOnce(response([self, group, colleague]));
	await act(async () => result.current.preview([group, colleague]));
	expect(result.current.selection).toEqual(
		expect.objectContaining({ enabled: false, subscribers: [group, colleague] }),
	);
	act(() => result.current.setSelection((previous) => ({ ...previous, enabled: true })));
	await act(async () => {
		await result.current.save();
	});
	expect(JSON.parse(mockFetch.mock.calls.at(-1)[1])).toEqual({
		enabled: true,
		includeComments: true,
	});
});

test("saving a parent refreshes the open article and preserves only independent draft edits", async () => {
	const savedByAnotherOwner: Subscriber = { kind: "user", value: "new@bank.ru", name: "New" };
	const parent = {
		...settings,
		target: { ...settings.target, nodeKind: "section" as const, path: "part/_index.md" },
	};
	const inherited = { kind: "section" as const, path: parent.target.path, title: "Part" };
	const child = { ...settings, via: [inherited], includeComments: false, subscribers: [group] };
	mockFetch.mockResolvedValueOnce(response(child));
	const article = renderHook(() => useObjectSubscriptionDraft("part/cards.md", true));
	await waitFor(() => expect(article.result.current.state.loading).toBe(false));
	const articleState = () => article.result.current.state;
	// Remove a group, add a colleague, and edit a flag before visiting the parent.
	act(() =>
		articleState().setSelection((selection) => ({ ...selection, subscribers: [colleague], includeComments: true })),
	);

	mockFetch.mockResolvedValueOnce(response(parent));
	const section = renderHook(() => useObjectSubscriptionDraft(parent.target.path, true));
	await waitFor(() => expect(section.result.current.state.loading).toBe(false));
	act(() => section.result.current.state.setSelection((selection) => ({ ...selection, enabled: false })));
	mockFetch.mockResolvedValueOnce(response({}));
	await act(async () => {
		expect(await section.result.current.saveChanges()).toBe(true);
	});
	section.unmount();
	const refreshed = deferred<ReturnType<typeof response>>();
	mockFetch.mockReturnValueOnce(refreshed.promise);
	act(() => articleState().retry());
	expect(articleState().loading).toBe(true);
	expect(await article.result.current.saveChanges()).toBe(false);
	await act(async () => {
		refreshed.resolve(response({ ...child, via: [], enabled: false, subscribers: [group, savedByAnotherOwner] }));
	});
	expect(articleState().settings.via).toEqual([]);
	expect(articleState().selection).toMatchObject({
		enabled: false,
		includeComments: true,
		subscribers: [savedByAnotherOwner, colleague],
	});
	await act(async () => {
		expect(await article.result.current.saveChanges()).toBe(true);
	});
	expect(JSON.parse(mockFetch.mock.calls.at(-1)[1])).toEqual({
		enabled: false,
		includeComments: true,
		subscribers: [colleague],
		removeSubscribers: [group],
	});
});

test("object settings keep subscription edits across tabs and save them once", async () => {
	const { result, rerender } = renderHook(({ active }) => useObjectSubscriptionDraft("cards.md", active), {
		initialProps: { active: false },
	});
	expect(mockFetch).not.toHaveBeenCalled();
	rerender({ active: true });
	await waitFor(() => expect(result.current.state.loading).toBe(false));
	act(() => result.current.state.setSelection((previous) => ({ ...previous, includeComments: false })));
	rerender({ active: false });
	expect(result.current.dirty).toBe(true);
	rerender({ active: true });
	expect(result.current.state.selection.includeComments).toBe(false);
	expect(mockFetch).toHaveBeenCalledTimes(1);
	mockFetch.mockResolvedValueOnce({ ok: false });
	await act(async () => {
		expect(await result.current.saveChanges()).toBe(false);
	});
	expect(result.current.dirty).toBe(true);
	await act(async () => {
		expect(await result.current.saveChanges()).toBe(true);
	});
	expect(result.current.dirty).toBe(false);
	await act(async () => {
		expect(await result.current.saveChanges()).toBe(true);
	});
	expect(mockFetch).toHaveBeenCalledTimes(3);
});
