import NotificationsList from "@ext/enterprise/notifications/center/components/NotificationsList";
import { notificationListRows } from "@ext/enterprise/notifications/center/logic/notificationListRows";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import { useNotificationsViewStore } from "@ext/enterprise/notifications/center/stores/NotificationsViewStore";
import type { NotificationItem } from "@ext/enterprise/notifications/center/types";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";

jest.mock("@ext/enterprise/notifications/center/components/NotificationCard", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker
	__esModule: true,
	default: ({
		item,
		onOpen,
		onExpand,
	}: {
		item: NotificationItem;
		onOpen: (item: NotificationItem) => void;
		onExpand?: () => void;
	}) => (
		<button data-notification-id={item.id} onClick={() => (onExpand ? onExpand() : onOpen(item))} type="button">
			{item.title}
		</button>
	),
}));
jest.mock("@ui-kit/LoadMoreTrigger", () => ({
	LoadMoreTrigger: ({ hasMore, isLoading, onLoad }: { hasMore: boolean; isLoading: boolean; onLoad: () => void }) =>
		hasMore && !isLoading ? (
			<button onClick={onLoad} type="button">
				Load next
			</button>
		) : null,
}));

const now = new Date("2026-11-17T12:00:00Z");
const item = (id: number, overrides: Partial<NotificationItem> = {}): NotificationItem => ({
	id,
	type: "article.changed",
	category: "content",
	objectsCount: 1,
	title: `Article ${id}`,
	actor: "Editor",
	resourceId: "bank/cards",
	reason: "addressee",
	moreReasons: [],
	requirement: "read",
	unread: true,
	createdAt: now.toISOString(),
	...overrides,
});

describe("notification list rows", () => {
	test("keeps notifications in period order", () => {
		const rows = notificationListRows(
			[item(8), item(7, { createdAt: "2026-11-16T12:00:00Z" })],
			"none",
			new Set(),
			now,
		);
		expect(rows.map((row) => row.key)).toEqual([
			"period:today",
			"notification:8",
			"period:yesterday",
			"notification:7",
		]);
	});
	test("searches displayed headings and full descriptions before grouping", () => {
		const history = [
			item(9, { title: "Тарифы банка" }),
			item(8, { title: "Вклады", text: "Обновлены ТАРИФЫ" }),
			item(7, { title: "Вклады", actor: "Тарифы" }),
		];
		const rows = notificationListRows(history, "none", new Set(), now, "тариф");
		expect(rows.map((row) => row.key)).toEqual(["period:today", "notification:9", "notification:8"]);
	});
	test("an expanded large stack consists of independently virtualizable cards", () => {
		const items = Array.from({ length: 5000 }, (_, id) => item(5000 - id));
		const rows = notificationListRows(items, "actor", new Set(["actor:today:Editor"]), now);
		expect(rows).toHaveLength(5001);
		expect(rows[1]).toMatchObject({ type: "stack", expanded: true });
		expect(rows[2]).toMatchObject({ type: "stack-item", item: { id: 4999 }, last: false });
		expect(rows.at(-1)).toMatchObject({ type: "stack-item", item: { id: 1 }, last: true });
		expect(new Set(rows.map((row) => row.key)).size).toBe(rows.length);
	});
});

describe("NotificationsList virtualization", () => {
	beforeEach(() => {
		jest.useFakeTimers();
		useNotificationCenterStore.setState(useNotificationCenterStore.getInitialState());
		useNotificationsViewStore.setState({ grouping: "none" });
		jest.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
			return this.dataset.testid === "notifications-list" ? 300 : 112;
		});
		jest.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(400);
	});
	afterEach(() => {
		jest.restoreAllMocks();
		jest.useRealTimers();
	});
	const renderList = () =>
		render(
			<TooltipProvider>
				<NotificationsList onOpen={jest.fn()} />
			</TooltipProvider>,
		);
	const scroll = (top: number) =>
		act(() => {
			const list = screen.getByTestId("notifications-list");
			list.scrollTop = top;
			fireEvent.scroll(list);
			jest.advanceTimersByTime(30);
		});

	test("renders a bounded window of a long list and retains the focused row", () => {
		useNotificationCenterStore.setState({ items: Array.from({ length: 5000 }, (_, id) => item(id + 1)) });
		const { container } = renderList();
		expect(screen.getByText("Article 1")).toBeTruthy();
		expect(container.querySelectorAll("[data-notification-id]").length).toBeLessThan(30);
		fireEvent.focus(screen.getByText("Article 1"));
		scroll(20000);
		expect(screen.getByText("Article 1")).toBeTruthy();
		expect(container.querySelectorAll("[data-notification-id]").length).toBeLessThan(30);
		expect(screen.queryByText("Article 2")).toBeNull();
	});

	test("expansion survives scrolling and older stack cards are virtualized too", () => {
		useNotificationCenterStore.setState({ items: Array.from({ length: 5000 }, (_, id) => item(5000 - id)) });
		useNotificationsViewStore.setState({ grouping: "actor" });
		const { container } = renderList();
		fireEvent.click(screen.getByRole("button", { expanded: false }));
		expect(screen.getByText("Article 4999")).toBeTruthy();
		scroll(20000);
		expect(container.querySelectorAll("[data-notification-id]").length).toBeLessThan(30);
		scroll(0);
		expect(screen.getByRole("button", { expanded: true })).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { expanded: true }));
		expect(screen.queryByText("Article 4999")).toBeNull();
	});

	test("search uses the scroll trigger even when only a later page matches", () => {
		const loadMore = jest.fn();
		useNotificationCenterStore.setState({ items: [item(1)], nextCursor: "1", loadMore });
		const { rerender } = render(<NotificationsList onOpen={jest.fn()} query="needle" />);
		fireEvent.click(screen.getByText("Load next"));
		expect(loadMore).toHaveBeenCalledTimes(1);
		act(() => useNotificationCenterStore.setState({ status: "loading" }));
		expect(screen.queryByText("Load next")).toBeNull();
		expect(loadMore).toHaveBeenCalledTimes(1);
		act(() => useNotificationCenterStore.setState({ status: "error" }));
		expect(screen.queryByText("Load next")).toBeNull();
		act(() => useNotificationCenterStore.setState({ status: "idle", nextCursor: "2" }));
		fireEvent.click(screen.getByText("Load next"));
		expect(loadMore).toHaveBeenCalledTimes(2);
		act(() =>
			useNotificationCenterStore.setState({ items: [item(1), item(2, { text: "Needle" })], nextCursor: null }),
		);
		expect(screen.getByText("Article 2")).toBeTruthy();
		expect(screen.queryByText("Article 1")).toBeNull();
		rerender(<NotificationsList onOpen={jest.fn()} />);
		expect(screen.getByText("Article 1")).toBeTruthy();
	});
	test("pagination keeps the existing load guard and resumes after a page arrives", () => {
		const loadMore = jest.fn();
		useNotificationCenterStore.setState({ items: [item(1)], nextCursor: "next", loadMore });
		renderList();
		fireEvent.click(screen.getByText("Load next"));
		expect(loadMore).toHaveBeenCalledTimes(1);
		act(() => useNotificationCenterStore.setState({ status: "loading" }));
		expect(screen.queryByText("Load next")).toBeNull();
		act(() => useNotificationCenterStore.setState({ status: "idle", items: [item(1), item(2)] }));
		fireEvent.click(screen.getByText("Load next"));
		expect(loadMore).toHaveBeenCalledTimes(2);
	});

	test("changing grouping or reloading history keeps the previous disclosure reset behavior", () => {
		const items = [item(2), item(1)];
		useNotificationCenterStore.setState({ items });
		useNotificationsViewStore.setState({ grouping: "actor" });
		renderList();
		fireEvent.click(screen.getByRole("button", { expanded: false }));
		act(() => useNotificationsViewStore.setState({ grouping: "none" }));
		act(() => useNotificationsViewStore.setState({ grouping: "actor" }));
		expect(screen.getByRole("button", { expanded: false })).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { expanded: false }));
		act(() => useNotificationCenterStore.setState({ items: [], status: "loading" }));
		act(() => useNotificationCenterStore.setState({ items, status: "idle" }));
		expect(screen.getByRole("button", { expanded: false })).toBeTruthy();
	});
});
