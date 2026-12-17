import type NotificationCenterClient from "@ext/enterprise/notifications/center/logic/NotificationCenterClient";
import {
	deliveryPosition,
	filtersFindNothing,
	hasFilters,
} from "@ext/enterprise/notifications/center/logic/notificationCenterLogic";
import type {
	NotificationItem,
	NotificationsFilters,
	NotificationsSummary,
	NotificationsTab,
} from "@ext/enterprise/notifications/center/types";
import { create } from "zustand";

export type Unreachable = "noAccess";

export type CatalogNotLoaded = { item: NotificationItem; catalogName: string };

interface NotificationCenterState {
	client: NotificationCenterClient | null;
	summary: NotificationsSummary | null;

	panelAnchor: HTMLElement | null;
	tab: NotificationsTab;
	filters: NotificationsFilters;
	items: NotificationItem[];
	nextCursor: string | null;
	status: "idle" | "loading" | "error";
	unreachable: Record<string, Unreachable>;
	catalogNotLoaded: CatalogNotLoaded | null;
	/** Navigation from the home page to an article remounts the center. */
	pendingRead: { id: number; path: string; from: string; catalog: boolean } | null;

	pendingTarget: AbortController | null;
	lastDeliveryPosition: number | null;
	/** Suppress repeat popups for items received before the history poll catches up. */
	handledPopupIds: ReadonlyMap<number, number>;
}

interface NotificationCenterActions {
	setClient: (client: NotificationCenterClient | null, key?: string) => void;
	refreshSummary: () => Promise<NotificationsSummary | null>;

	openPanel: (anchor: HTMLElement) => void;
	closePanel: (continuingTarget?: AbortSignal) => void;
	setTab: (tab: NotificationsTab) => void;
	setFilters: (filters: NotificationsFilters) => void;
	resetFilters: () => void;
	loadMore: () => Promise<void>;
	retryHistory: () => Promise<void>;
	setRead: (ids: number[], read: boolean) => Promise<void>;
	markAllRead: () => Promise<void>;
	receive: (item: NotificationItem) => void;
	markSynced: (position: number) => void;
	markPopupsHandled: (items: Pick<NotificationItem, "id" | "deliveryRevision">[]) => void;
	setUnreachable: (key: string, kind: Unreachable) => void;
	setCatalogNotLoaded: (value: CatalogNotLoaded | null) => void;
	setPendingRead: (value: NotificationCenterState["pendingRead"]) => void;
	reset: () => void;
}

export type NotificationCenterStore = NotificationCenterState & NotificationCenterActions;

const initialState: NotificationCenterState = {
	client: null,
	summary: null,
	panelAnchor: null,
	tab: "all",
	filters: {},
	items: [],
	nextCursor: null,
	status: "idle",
	unreachable: {},
	catalogNotLoaded: null,
	pendingRead: null,
	pendingTarget: null,
	lastDeliveryPosition: null,
	handledPopupIds: new Map(),
};

// GES sends UTC ISO timestamps. Compare all six fractional digits even for an older server's milliseconds.
const newestFirst = (a: NotificationItem, b: NotificationItem) => {
	const left = a.createdAt.slice(0, -1).padEnd(26, "0");
	const right = b.createdAt.slice(0, -1).padEnd(26, "0");
	return right.localeCompare(left) || b.id - a.id;
};

export const useNotificationCenterStore = create<NotificationCenterStore>((set, get) => {
	// Answers of an older tab or an older first page must not overwrite the current list.
	let session = 0;
	let summaryRequest = 0;
	let sessionKey: string | undefined;
	let loadId = 0;

	// By id, not by the old list: a page may load while GES answers.
	const setUnread = (ids: number[], unread: (id: number) => boolean) =>
		set((state) => {
			const flip = (list: NotificationItem[]) =>
				list.map((item) => (ids.includes(item.id) ? { ...item, unread: unread(item.id) } : item));
			return { items: flip(state.items) };
		});

	const loadPage = async (reset: boolean) => {
		const { client, tab, filters, nextCursor } = get();
		if (!client) return;
		const id = reset ? ++loadId : loadId;
		set(reset ? { status: "loading", items: [], nextCursor: null, unreachable: {} } : { status: "loading" });
		const page = filtersFindNothing(filters)
			? { items: [], nextCursor: null }
			: await client.history(tab, reset ? undefined : (nextCursor ?? undefined), filters);
		if (id !== loadId) return;
		if (!page) return set({ status: "error" });
		set((state) => ({
			status: "idle",
			// A reset cleared the old list before fetching. Items already here may have arrived during the request.
			items: [
				...state.items,
				...page.items.filter((item) => !state.items.some((seen) => seen.id === item.id)),
			].sort(newestFirst),
			nextCursor: page.nextCursor,
		}));
	};

	return {
		...initialState,

		setClient: (client, key) => {
			if (sessionKey !== key) get().reset();
			sessionKey = key;
			set({ client });
		},

		refreshSummary: async () => {
			const client = get().client;
			if (!client) return null;
			const request = ++summaryRequest;
			const current = () => request === summaryRequest && get().client === client;
			const summary = await client.summary();
			if (!current() || !summary) return null;
			set({ summary });

			const { panelAnchor, items } = get();
			if (!panelAnchor) return summary;
			const checked = new Set(items.filter((item) => item.type === "module.published").map((item) => item.id));
			if (checked.size) {
				const visible = await client.visibleIds([...checked]);
				if (!current()) return null;
				if (visible && panelAnchor === get().panelAnchor) {
					for (const id of visible) checked.delete(id);
					if (checked.size)
						set((state) => ({
							items: state.items.filter((item) => !checked.has(item.id)),
						}));
				}
			}
			return summary;
		},

		openPanel: (panelAnchor) => {
			set({ panelAnchor });
			void loadPage(true);
		},

		closePanel: (continuingTarget) => {
			const pending = get().pendingTarget;
			if (pending && pending.signal !== continuingTarget) pending.abort();
			set({ panelAnchor: null });
		},

		setTab: (tab) => {
			if (tab === get().tab) return;
			set({ tab });
			void loadPage(true);
		},

		setFilters: (filters) => {
			set({ filters });
			void loadPage(true);
		},

		resetFilters: () => {
			set({ tab: initialState.tab, filters: {} });
			void loadPage(true);
		},

		loadMore: async () => {
			const { nextCursor, status } = get();
			if (!nextCursor || status === "loading") return;
			await loadPage(false);
		},
		retryHistory: async () => {
			const { nextCursor, status } = get();
			if (status === "error") await loadPage(!nextCursor);
		},

		setRead: async (ids, read) => {
			const client = get().client;
			if (!client || !ids.length) return;
			const { items } = get();
			const started = session;
			const wasUnread = new Map(items.map((item) => [item.id, item.unread]));
			// Marked unread by hand: not news for a popup.
			if (!read) get().markPopupsHandled(items.filter((item) => ids.includes(item.id)));
			setUnread(ids, () => !read);
			const saved = await client.markRead(ids, read);
			if (started !== session) return;
			if (!saved) setUnread(ids, (id) => wasUnread.get(id) ?? read);
			await get().refreshSummary();
		},

		markAllRead: async () => {
			const client = get().client;
			if (!client) return;
			const read = get()
				.items.filter((item) => item.unread)
				.map((item) => item.id);
			setUnread(read, () => false);
			const started = session;
			const saved = await client.markAllRead();
			if (started !== session) return;
			if (!saved) setUnread(read, () => true);
			await get().refreshSummary();
		},

		receive: (item) =>
			set((state) => {
				if (!state.panelAnchor) return state;
				// The client cannot tell whether a new one passes the filter: the next load will.
				if (hasFilters(state.filters) || state.items.some((i) => i.id === item.id)) return state;
				return { items: [item, ...state.items].sort(newestFirst) };
			}),

		markSynced: (position) =>
			set((state) => {
				if (state.lastDeliveryPosition !== null && state.lastDeliveryPosition >= position) return state;
				return {
					lastDeliveryPosition: position,
					handledPopupIds: new Map([...state.handledPopupIds].filter(([, seen]) => seen > position)),
				};
			}),
		markPopupsHandled: (items) =>
			set((state) => {
				const handledPopupIds = new Map(state.handledPopupIds);
				for (const item of items) {
					const position = deliveryPosition(item);
					if (position > (state.lastDeliveryPosition ?? 0)) handledPopupIds.set(item.id, position);
				}
				return { handledPopupIds };
			}),
		setUnreachable: (key, kind) => set((state) => ({ unreachable: { ...state.unreachable, [key]: kind } })),

		setCatalogNotLoaded: (catalogNotLoaded) => set({ catalogNotLoaded }),
		setPendingRead: (pendingRead) => set({ pendingRead }),

		reset: () => {
			get().pendingTarget?.abort();
			++session;
			++summaryRequest;
			++loadId;
			set({ ...initialState, client: get().client });
		},
	};
});
