import type NotificationCenterClient from "@ext/enterprise/notifications/center/NotificationCenterClient";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/NotificationCenterStore";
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
	groupKey: `group/docs:${id}.md`,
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

	test("loads the unread tab when the panel opens, then the next page", async () => {
		const { client, calls } = fakeClient(
			{
				"unread:": { items: [item(3), item(2)], nextCursor: "c1" },
				"unread:c1": { items: [item(1)], nextCursor: null },
			},
			{ unread: 3, actionRequired: 0, unreadObjects: [], latestUnreadId: null },
		);
		store().setClient(client as unknown as NotificationCenterClient);

		store().openPanel(avatar);
		await flush();
		await store().loadMore();

		expect(calls).toEqual(["unread:", "unread:c1"]);
		expect(store().items.map((i) => i.id)).toEqual([3, 2, 1]);
		expect(store().nextCursor).toBeNull();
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

		store().setTab("all");
		await flush();

		expect(store().items.map((i) => i.id)).toEqual([2, 1]);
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

	test("reading all leaves what waits for an action unread", async () => {
		const { client } = fakeClient(
			{ "unread:": { items: [item(2, { requirementState: "pending" }), item(1)], nextCursor: null } },
			{ unread: 1, actionRequired: 1, unreadObjects: [], latestUnreadId: null },
		);
		store().setClient(client as unknown as NotificationCenterClient);
		store().openPanel(avatar);
		await flush();

		await store().markAllRead();

		expect(client.markAllRead).toHaveBeenCalled();
		expect(store().items.map((i) => [i.id, i.unread])).toEqual([
			[2, true],
			[1, false],
		]);
	});

	test("a mark GES refused is rolled back", async () => {
		const { client } = fakeClient(
			{ "unread:": { items: [item(2, { requirementState: "pending" }), item(1)], nextCursor: null } },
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
			{ "unread:": { items: [item(1)], nextCursor: null } },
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
			{ "unread:": { items: [item(1)], nextCursor: null } },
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
			{ "unread:": { items: [item(2)], nextCursor: null } },
			{ unread: 1, actionRequired: 0, unreadObjects: [], latestUnreadId: null },
		);
		store().setClient(client as unknown as NotificationCenterClient);
		store().openPanel(avatar);
		await flush();

		const filters = { from: "2026-10-01T00:00:00.000Z", actors: ["ivan@bank.ru"], catalogs: ["bank/cards"] };
		store().setFilters(filters);
		await flush();

		expect(client.history).toHaveBeenLastCalledWith("unread", undefined, filters);
	});

	test.each([[{ actors: [] }], [{ catalogs: [] }]])(
		"with %j nothing is asked and nothing is shown",
		async (filters) => {
			const { client } = fakeClient(
				{ "unread:": { items: [item(2)], nextCursor: null } },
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

	test("reset goes back to the unread ones of any date and author", async () => {
		const { client } = fakeClient({}, { unread: 0, actionRequired: 0, unreadObjects: [], latestUnreadId: null });
		store().setClient(client as unknown as NotificationCenterClient);
		store().setTab("all");
		store().setFilters({ to: "2026-10-21T23:59:59.999Z" });

		store().resetFilters();
		await flush();

		expect(store().tab).toBe("unread");
		expect(store().filters).toEqual({});
		expect(client.history).toHaveBeenLastCalledWith("unread", undefined, {});
	});

	test("the last shown popup only moves forward", () => {
		store().markShown(5);
		store().markShown(3);
		expect(store().lastShownId).toBe(5);
	});
});
