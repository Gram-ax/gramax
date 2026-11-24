import type NotificationCenterClient from "@ext/enterprise/notifications/center/NotificationCenterClient";
import {
	filtersFindNothing,
	hasFilters,
	isActionRequired,
} from "@ext/enterprise/notifications/center/notificationCenterLogic";
import type {
	NotificationItem,
	NotificationsFilters,
	NotificationsSummary,
	NotificationsTab,
} from "@ext/enterprise/notifications/center/types";
import { create } from "zustand";

export type Unreachable = "deleted" | "noAccess";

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
	reasonShownFor: number | null;
	unreachable: Record<number, Unreachable>;
	catalogNotLoaded: CatalogNotLoaded | null;

	lastShownId: number | null;
}

interface NotificationCenterActions {
	setClient: (client: NotificationCenterClient | null) => void;
	refreshSummary: () => Promise<NotificationsSummary | null>;

	openPanel: (anchor: HTMLElement) => void;
	closePanel: () => void;
	setTab: (tab: NotificationsTab) => void;
	setFilters: (filters: NotificationsFilters) => void;
	resetFilters: () => void;
	loadMore: () => Promise<void>;
	toggleReason: (id: number) => void;

	setRead: (ids: number[], read: boolean) => Promise<void>;
	markAllRead: () => Promise<void>;
	receive: (item: NotificationItem) => void;
	markShown: (id: number) => void;
	setUnreachable: (id: number, kind: Unreachable) => void;
	setCatalogNotLoaded: (value: CatalogNotLoaded | null) => void;
	reset: () => void;
}

export type NotificationCenterStore = NotificationCenterState & NotificationCenterActions;

const initialState: NotificationCenterState = {
	client: null,
	summary: null,
	panelAnchor: null,
	tab: "unread",
	filters: {},
	items: [],
	nextCursor: null,
	status: "idle",
	reasonShownFor: null,
	unreachable: {},
	catalogNotLoaded: null,
	lastShownId: null,
};

export const useNotificationCenterStore = create<NotificationCenterStore>((set, get) => {
	// Answers of an older tab or an older first page must not overwrite the current list.
	let loadId = 0;

	// By id, not by the old list: a page may load while GES answers.
	const setUnread = (ids: number[], unread: (id: number) => boolean) =>
		set((state) => ({
			items: state.items.map((item) => (ids.includes(item.id) ? { ...item, unread: unread(item.id) } : item)),
		}));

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
			items: reset
				? page.items
				: [...state.items, ...page.items.filter((i) => !state.items.some((s) => s.id === i.id))],
			nextCursor: page.nextCursor,
		}));
	};

	return {
		...initialState,

		setClient: (client) => set({ client }),

		refreshSummary: async () => {
			const client = get().client;
			if (!client) return null;
			const summary = await client.summary();
			if (summary) set({ summary });
			return summary;
		},

		openPanel: (panelAnchor) => {
			set({ panelAnchor, reasonShownFor: null });
			void loadPage(true);
		},

		closePanel: () => set({ panelAnchor: null, reasonShownFor: null }),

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
			set({ tab: "unread", filters: {} });
			void loadPage(true);
		},

		loadMore: async () => {
			const { nextCursor, status } = get();
			if (!nextCursor || status === "loading") return;
			await loadPage(false);
		},

		toggleReason: (id) => set((state) => ({ reasonShownFor: state.reasonShownFor === id ? null : id })),

		setRead: async (ids, read) => {
			const client = get().client;
			if (!client || !ids.length) return;
			const wasUnread = new Map(get().items.map((item) => [item.id, item.unread]));
			// Marked unread by hand: not news for a popup.
			if (!read) get().markShown(Math.max(...ids));
			setUnread(ids, () => !read);
			if (!(await client.markRead(ids, read))) setUnread(ids, (id) => wasUnread.get(id) ?? read);
			await get().refreshSummary();
		},

		markAllRead: async () => {
			const client = get().client;
			if (!client) return;
			// GES leaves what waits for an action unread: the list shows the same.
			const read = get()
				.items.filter((item) => item.unread && !isActionRequired(item))
				.map((item) => item.id);
			setUnread(read, () => false);
			if (!(await client.markAllRead())) setUnread(read, () => true);
			await get().refreshSummary();
		},

		receive: (item) =>
			set((state) => {
				// The client cannot tell whether a new one passes the filter: the next load will.
				if (!state.panelAnchor || hasFilters(state.filters) || state.items.some((i) => i.id === item.id))
					return state;
				return { items: [item, ...state.items] };
			}),

		markShown: (id) => set((state) => ({ lastShownId: Math.max(state.lastShownId ?? id, id) })),

		setUnreachable: (id, kind) => set((state) => ({ unreachable: { ...state.unreachable, [id]: kind } })),

		setCatalogNotLoaded: (catalogNotLoaded) => set({ catalogNotLoaded }),

		reset: () => set({ ...initialState, client: get().client }),
	};
});
