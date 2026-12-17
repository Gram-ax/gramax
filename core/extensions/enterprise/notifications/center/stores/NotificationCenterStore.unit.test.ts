import type NotificationCenterClient from "@ext/enterprise/notifications/center/logic/NotificationCenterClient";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import type {
	NotificationItem,
	NotificationsPage,
	NotificationsSummary,
	NotificationsTab,
} from "@ext/enterprise/notifications/center/types";

const item = (id: number, overrides: Partial<NotificationItem> = {}): NotificationItem => ({
	id,
	type: "article.changed",
	category: "content",
	title: `Article ${id}`,
	objectsCount: 1,
	reason: "addressee",
	moreReasons: [],
	requirement: "read",
	unread: true,
	createdAt: "2026-10-21T10:00:00.000Z",
	...overrides,
});

const fakeClient = (pages: Record<string, NotificationsPage>, summary: NotificationsSummary) => {
	const calls: string[] = [];
	const client = {
		summary: jest.fn(async () => summary),
		history: jest.fn(async (tab: NotificationsTab, cursor?: string) => {
			calls.push(`${tab}:${cursor ?? ""}`);
			return pages[`${tab}:${cursor ?? ""}`] ?? { items: [], nextCursor: null };
		}),

		markRead: jest.fn(async () => true),
		markAllRead: jest.fn(async () => true),
	};
	return { client, calls };
};

const store = () => useNotificationCenterStore.getState();
const avatar = document.createElement("span");
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("NotificationCenterStore", () => {
	beforeEach(() => {
		useNotificationCenterStore.setState(useNotificationCenterStore.getInitialState());
	});

	test("discards a late summary after a session reset even when the same client is reused", async () => {
		const old = Promise.withResolvers<NotificationsSummary>();
		const fresh = { unread: 2, actionRequired: 0, unreadObjects: [], latestUnreadId: 2 };
		const { client } = fakeClient({}, fresh);
		client.summary.mockReturnValueOnce(old.promise);
		store().setClient(client as unknown as NotificationCenterClient);
		const previous = store().refreshSummary();
		store().reset();
		await store().refreshSummary();
		old.resolve({ ...fresh, unread: 11 });
		expect(await previous).toBeNull();
		expect(store().summary).toEqual(fresh);
	});

	test("removes revoked module cards from an open panel while keeping other visible cards", async () => {
		const cards = [1, 2, 3].map((id) => item(id, { type: "module.published" }));
		const { client } = fakeClient(
			{ "all:": { items: cards, nextCursor: null } },
			{
				unread: 1,
				actionRequired: 0,
				unreadObjects: [],
				latestUnreadId: 3,
			},
		);
		const visibleIds = jest.fn(async () => [2]);
		store().setClient({ ...client, visibleIds } as unknown as NotificationCenterClient);
		store().openPanel(avatar);
		await flush();
		await store().refreshSummary();
		expect(store().items.map((card) => card.id)).toEqual([2]);
		expect(visibleIds).toHaveBeenCalledTimes(1);
	});

	test("loads all notifications when the panel opens, then the next page", async () => {
		const { client, calls } = fakeClient(
			{
				"all:": { items: [item(3), item(2)], nextCursor: "c1" },
				"all:c1": { items: [item(1)], nextCursor: null },
			},
			{ unread: 3, actionRequired: 0, unreadObjects: [], latestUnreadId: null },
		);
		store().setClient(client as unknown as NotificationCenterClient);

		store().openPanel(avatar);
		await flush();
		await store().loadMore();

		expect(calls).toEqual(["all:", "all:c1"]);
		expect(store().items.map((i) => i.id)).toEqual([3, 2, 1]);
		expect(store().nextCursor).toBeNull();
	});

	test("retries a failed next page with the same cursor and keeps the first page", async () => {
		const first = item(3);
		const second = item(2);
		const { client } = fakeClient(
			{ "all:": { items: [first], nextCursor: "c1" }, "all:c1": { items: [second], nextCursor: null } },
			{ unread: 2, actionRequired: 0, unreadObjects: [], latestUnreadId: null },
		);
		store().setClient(client as unknown as NotificationCenterClient);
		store().openPanel(avatar);
		await flush();
		client.history.mockResolvedValueOnce(null);
		await store().loadMore();
		expect(store()).toMatchObject({ items: [first], nextCursor: "c1", status: "error" });

		await store().retryHistory();

		expect(client.history.mock.calls.map(([, cursor]) => cursor)).toEqual([undefined, "c1", "c1"]);
		expect(store()).toMatchObject({ items: [first, second], nextCursor: null, status: "idle" });
	});

	test("switching the tab drops the old list", async () => {
		const { client } = fakeClient(
			{
				"unread:": { items: [item(2)], nextCursor: null },
				"all:": { items: [item(2), item(1)], nextCursor: null },
			},
			{ unread: 1, actionRequired: 0, unreadObjects: [], latestUnreadId: null },
		);
		store().setClient(client as unknown as NotificationCenterClient);
		store().openPanel(avatar);
		await flush();

		store().setTab("unread");
		await flush();

		expect(store().items.map((i) => i.id)).toEqual([2]);
	});

	test("an arrival survives a first-page response taken before its transaction committed", async () => {
		const pending = Promise.withResolvers<NotificationsPage>();
		const { client } = fakeClient({}, { unread: 1, actionRequired: 0, unreadObjects: [], latestUnreadId: 2 });
		client.history.mockImplementation(() => pending.promise);
		store().setClient(client as unknown as NotificationCenterClient);
		store().openPanel(avatar);
		store().receive(item(1, { createdAt: "2026-10-21T10:01:00Z", deliveryRevision: 2 }));
		pending.resolve({
			items: [item(2, { createdAt: "2026-10-21T10:00:00Z", deliveryRevision: 1 })],
			nextCursor: null,
		});
		await flush();
		expect(store().items.map(({ id }) => id)).toEqual([1, 2]);
	});

	test("keeps a delayed WebSocket card below a newer publication when the next page arrives", async () => {
		const newer = item(1, { createdAt: "2026-10-21T10:00:00.123003Z" });
		const middle = item(2, { createdAt: "2026-10-21T10:00:00.123002Z" });
		const delayed = item(3, { createdAt: "2026-10-21T10:00:00.123001Z" });
		const { client } = fakeClient(
			{ "all:": { items: [newer], nextCursor: "next" }, "all:next": { items: [middle], nextCursor: null } },
			{ unread: 3, actionRequired: 0, unreadObjects: [], latestUnreadId: 3 },
		);
		store().setClient(client as unknown as NotificationCenterClient);
		store().openPanel(avatar);
		await flush();
		store().receive(delayed);
		await store().loadMore();
		expect(store().items.map(({ id }) => id)).toEqual([1, 2, 3]);
	});

	test("marking unread flips the item and refreshes the counter", async () => {
		const { client } = fakeClient(
			{ "all:": { items: [item(1, { unread: false })], nextCursor: null } },
			{ unread: 1, actionRequired: 0, unreadObjects: [], latestUnreadId: null },
		);
		store().setClient(client as unknown as NotificationCenterClient);
		store().setTab("all");
		store().openPanel(avatar);
		await flush();

		await store().setRead([1], false);

		expect(client.markRead).toHaveBeenCalledWith([1], false);
		expect(store().items[0].unread).toBe(true);
		expect(store().summary?.unread).toBe(1);
	});

	test("a mark GES refused is rolled back", async () => {
		const { client } = fakeClient(
			{ "all:": { items: [item(2, { requirementState: "pending" }), item(1)], nextCursor: null } },
			{ unread: 1, actionRequired: 1, unreadObjects: [], latestUnreadId: null },
		);
		client.markRead.mockResolvedValue(false);
		client.markAllRead.mockResolvedValue(false);
		store().setClient(client as unknown as NotificationCenterClient);
		store().openPanel(avatar);
		await flush();

		await store().setRead([1], true);
		await store().markAllRead();

		expect(store().items.map((i) => [i.id, i.unread])).toEqual([
			[2, true],
			[1, true],
		]);
	});

	test("a notification that came while the panel is open goes on top, once", async () => {
		const { client } = fakeClient(
			{ "all:": { items: [item(1)], nextCursor: null } },
			{ unread: 1, actionRequired: 0, unreadObjects: [], latestUnreadId: null },
		);
		store().setClient(client as unknown as NotificationCenterClient);
		store().openPanel(avatar);
		await flush();

		store().receive(item(2));
		store().receive(item(2));

		expect(store().items.map((i) => i.id)).toEqual([2, 1]);
	});

	test("under a filter a new notification waits for the next load", async () => {
		const { client } = fakeClient(
			{ "all:": { items: [item(1)], nextCursor: null } },
			{ unread: 1, actionRequired: 0, unreadObjects: [], latestUnreadId: null },
		);
		store().setClient(client as unknown as NotificationCenterClient);
		store().openPanel(avatar);
		store().setFilters({ catalogs: ["group/docs"] });
		await flush();

		store().receive(item(2));

		expect(store().items.map((i) => i.id)).toEqual([1]);
	});

	test("filters reload the list and go to GES with it", async () => {
		const { client } = fakeClient(
			{ "all:": { items: [item(2)], nextCursor: null } },
			{ unread: 1, actionRequired: 0, unreadObjects: [], latestUnreadId: null },
		);
		store().setClient(client as unknown as NotificationCenterClient);
		store().openPanel(avatar);
		await flush();

		const filters = { from: "2026-10-01T00:00:00.000Z", actors: ["ivan@bank.ru"], catalogs: ["bank/cards"] };
		store().setFilters(filters);
		await flush();

		expect(client.history).toHaveBeenLastCalledWith("all", undefined, filters);
	});

	test.each([[{ actors: [] }], [{ catalogs: [] }]])(
		"with %j nothing is asked and nothing is shown",
		async (filters) => {
			const { client } = fakeClient(
				{ "all:": { items: [item(2)], nextCursor: null } },
				{ unread: 1, actionRequired: 0, unreadObjects: [], latestUnreadId: null },
			);
			store().setClient(client as unknown as NotificationCenterClient);
			store().openPanel(avatar);
			await flush();
			client.history.mockClear();

			store().setFilters(filters);
			await flush();

			expect(client.history).not.toHaveBeenCalled();
			expect(store().items).toEqual([]);
		},
	);

	test("reset goes back to all notifications of any date and author", async () => {
		const { client } = fakeClient({}, { unread: 0, actionRequired: 0, unreadObjects: [], latestUnreadId: null });
		store().setClient(client as unknown as NotificationCenterClient);
		store().setTab("unread");
		store().setFilters({ to: "2026-10-21T23:59:59.999Z" });

		store().resetFilters();
		await flush();

		expect(store().tab).toBe("all");
		expect(store().filters).toEqual({});
		expect(client.history).toHaveBeenLastCalledWith("all", undefined, {});
	});

	test("the history cursor only moves forward", () => {
		store().markSynced(5);
		store().markSynced(3);
		expect(store().lastDeliveryPosition).toBe(5);
	});
});
