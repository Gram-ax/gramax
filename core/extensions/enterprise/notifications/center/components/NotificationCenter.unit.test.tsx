import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import type FetchResponse from "@core-ui/ApiServices/Types/FetchResponse";
import { PlatformServiceNew } from "@core-ui/PlatformService";
import { gesEventsSocket, NOTIFICATION_ITEM_EVENT } from "@ext/enterprise/events/socket/GesEventsSocket";
import { useGesEventsSocketStore } from "@ext/enterprise/events/socket/gesEventsSocketStore";
import {
	POLL_INTERVAL,
	useNotificationSocket,
	useOpenNotification,
	useOpenSubscriptionSettings,
	useSummaryPolling,
} from "@ext/enterprise/notifications/center/components/NotificationCenter";
import { showNotificationPopup } from "@ext/enterprise/notifications/center/components/showNotificationPopup";
import NotificationCenterClient from "@ext/enterprise/notifications/center/logic/NotificationCenterClient";
import { registerNotificationTarget } from "@ext/enterprise/notifications/center/logic/notificationNavigation";
import { descriptionOf } from "@ext/enterprise/notifications/center/logic/notificationTexts";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import type { NotificationItem } from "@ext/enterprise/notifications/center/types";
import { openAppSettings } from "@ext/settings/components/AppSettingsTrigger";
import { Level } from "@ext/settings/logic/settings";
import { act, renderHook } from "@testing-library/react";
import { toast } from "@ui-kit/Toast";

let mockRoute: string;
let mockBasePath = "";
let mockPage: { pathname: string; requestedPath?: string; errorCode?: number };
const mockPushPath = jest.fn();
jest.mock("@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider", () => ({
	useArticlePropsStore: (selector: (s: { data: typeof mockPage }) => unknown) => selector({ data: mockPage }),
}));
jest.mock("@core/Api/useRouter", () => ({
	useRouter: () => ({ pushPath: mockPushPath, path: mockRoute, basePath: mockBasePath }),
}));

jest.mock("@ext/enterprise/notifications/center/components/showNotificationPopup", () => ({
	showNotificationPopup: jest.fn(),
}));

jest.mock("@ext/enterprise/events/socket/useGesSocketCredentials", () => ({
	useGesSocketCredentials: () => ({ gesUrl: "https://example.org", userEmail: "reader@example.org", token: "test" }),
}));

jest.mock("@ui-kit/Toast", () => ({ toast: jest.fn() }));

jest.mock("@ext/settings/components/AppSettingsTrigger", () => ({ openAppSettings: jest.fn() }));
jest.mock("@ext/enterprise/notifications/subscriptions/objectNotificationsTab", () => ({
	useHasObjectNotifications: () => false,
}));

test("the email settings link opens the personal notifications tab once after login", () => {
	const platform = jest.spyOn(PlatformServiceNew, "isWeb", "get").mockReturnValue(true);
	const originalUrl = window.location.href;
	try {
		window.history.replaceState(null, "", "?notificationSettings=personal&lang=ru");
		const { rerender } = renderHook(({ enabled }) => useOpenSubscriptionSettings(enabled), {
			initialProps: { enabled: false },
		});
		expect(openAppSettings).not.toHaveBeenCalled();
		rerender({ enabled: true });
		expect(openAppSettings).toHaveBeenCalledWith(Level.app, "notifications");
		expect(window.location.search).toBe("?lang=ru");
		rerender({ enabled: false });
		rerender({ enabled: true });
		expect(openAppSettings).toHaveBeenCalledTimes(1);
	} finally {
		platform.mockRestore();
		window.history.replaceState(null, "", originalUrl);
	}
});

const broadcast: NotificationItem = {
	id: 9,
	type: "broadcast",
	category: "content",
	title: "Новые тарифы",
	objectsCount: 1,
	reason: "addressee",
	moreReasons: [],
	requirement: "read",
	requirementState: "pending",
	unread: true,
	createdAt: "2026-10-21T10:00:00.000Z",
};

test("localizes every group grant in the same invitation card", () => {
	const textParts = [
		{ key: "catalog-invitation.group-granted", values: { group: "Maintainers", role: "editor" } },
		{ key: "catalog-invitation.group-granted", values: { group: "Writers", role: "reader" } },
	];
	expect(descriptionOf({ ...broadcast, templates: { textParts } })).toBe(
		"The group “Maintainers” was granted the Editor role. The group “Writers” was granted the Reader role.",
	);
});

test.each([
	["missing", ""],
	["live", ""],
	["legacy-404", ""],
	["legacy-live", ""],
	["legacy-404", "/help"],
	["legacy-live", "/help"],
])("marks only successfully opened articles as read (%s, portal prefix %s)", async (scenario, basePath) => {
	const legacy = scenario.startsWith("legacy");
	const target = { kind: scenario === "missing" ? "notFound" : "article", pathname: "/cards/target" };
	const resolve = jest.fn().mockResolvedValue(target);
	const setRead = jest.fn();
	useNotificationCenterStore.setState({ client: { resolve } as unknown as NotificationCenterClient, setRead });
	mockBasePath = basePath;
	mockRoute = `${basePath}/previous`;
	mockPage = { pathname: "/previous" };
	const { result, rerender } = renderHook(() => useOpenNotification(jest.fn()));
	const item = {
		...broadcast,
		...(legacy ? { articleUrl: target.pathname } : { resourceId: "a/cards", path: "target.md" }),
	};
	await act(async () => result.current.current(item));
	expect(mockPushPath).toHaveBeenCalledWith(target.pathname);
	expect(setRead).not.toHaveBeenCalled();
	mockRoute = basePath + target.pathname;
	rerender();
	expect(setRead).not.toHaveBeenCalled();
	mockPage = { pathname: target.pathname, errorCode: scenario.endsWith("live") ? 0 : 404 };
	rerender();
	if (scenario.endsWith("live")) expect(setRead).toHaveBeenCalledWith([item.id], true);
	else expect(setRead).not.toHaveBeenCalled();
	mockBasePath = "";
	useNotificationCenterStore.setState(useNotificationCenterStore.getInitialState());
});

test.each([true, false])(
	"opens the selected article only after checkout succeeds in its catalog (success=%s)",
	async (ok) => {
		const item = {
			...broadcast,
			unread: false,
			branch: "release/docs",
			path: "docs/A.md",
			resourceId: "bank/cards",
		};
		const target = {
			kind: "checkout",
			catalogName: "cards",
			currentBranch: "feature",
			branch: "release/docs",
			articlePath: "cards/docs/A.md",
		};
		const resolve = jest
			.fn()
			.mockResolvedValueOnce(target)
			.mockResolvedValueOnce({ kind: "article", pathname: "/released-article" });
		useNotificationCenterStore.setState({ client: { resolve } as unknown as NotificationCenterClient });
		const checkout = jest.fn().mockResolvedValue({ ok });
		mockPushPath.mockClear();
		const { result } = renderHook(() => useOpenNotification(checkout));
		await act(async () => result.current.current(item));
		expect(resolve).toHaveBeenCalledWith(item);
		expect(checkout).toHaveBeenCalledWith("release/docs", undefined, target);
		expect(resolve).toHaveBeenCalledTimes(ok ? 2 : 1);
		if (ok) expect(mockPushPath).toHaveBeenCalledWith("/released-article");
		else expect(mockPushPath).not.toHaveBeenCalled();
	},
);

describe("opening a published notification", () => {
	const item = { ...broadcast, type: "catalog.invitation", target: { kind: "catalog", href: "/cards" } };
	const setRead = jest.fn();
	const render = () => {
		const client = new NotificationCenterClient({ getNotificationsHistory: jest.fn() } as unknown as ApiUrlCreator);
		useNotificationCenterStore.setState({ client, panelAnchor: document.body, setRead });
		const { result, rerender, unmount } = renderHook(() => useOpenNotification(jest.fn()));
		return { open: result.current.current, rerender, unmount };
	};

	beforeEach(() => {
		mockRoute = "/previous";
		mockBasePath = "";
		mockPage = { pathname: "/previous" };
		mockPushPath.mockClear();
		setRead.mockClear();
	});
	afterEach(() => {
		jest.restoreAllMocks();
		useNotificationCenterStore.setState(useNotificationCenterStore.getInitialState());
	});

	test("a catalog invitation is read on click and can reopen from history after a 404", async () => {
		const invitation = { ...item, type: "module.published", publisherKind: "catalog.shared" };
		jest.spyOn(FetchService, "fetch").mockResolvedValue({
			ok: true,
			json: async () => ({ items: [invitation] }),
		} as FetchResponse<unknown>);
		const { open, rerender } = render();
		await act(async () => {
			const opening = open(invitation);
			expect(setRead).toHaveBeenCalledWith([invitation.id], true);
			expect(mockPushPath).not.toHaveBeenCalled();
			await opening;
		});
		mockRoute = "/cards";
		mockPage = { pathname: "/cards", errorCode: 404 };
		rerender();
		await act(async () => open({ ...invitation, unread: false }));
		expect(setRead).toHaveBeenCalledTimes(1);
		expect(mockPushPath).toHaveBeenCalledTimes(2);
	});

	test("closing the panel cancels a pending lookup even if the server still returns the target", async () => {
		let respond: () => void;
		const fetch = jest.fn(
			() =>
				new Promise((resolve) => {
					respond = () => resolve({ ok: true, json: async () => ({ items: [item] }) });
				}),
		);
		jest.spyOn(FetchService, "fetch").mockImplementation(fetch as typeof FetchService.fetch);
		const { open } = render();
		await act(async () => {
			const opening = open(item);
			useNotificationCenterStore.getState().closePanel();
			respond();
			await opening;
		});
		expect(mockPushPath).not.toHaveBeenCalled();
		expect(setRead).not.toHaveBeenCalled();
		expect(useNotificationCenterStore.getState().unreachable).toEqual({});
	});

	test("a 503 leaves the card clickable and a successful retry starts opening the catalog", async () => {
		jest.spyOn(FetchService, "fetch").mockImplementation(
			jest
				.fn()
				.mockResolvedValueOnce({ ok: false, status: 503 })
				.mockResolvedValueOnce({ ok: true, json: async () => ({ items: [item] }) }),
		);
		const { open } = render();
		await act(async () => open(item));
		expect(useNotificationCenterStore.getState().unreachable).toEqual({});
		expect(useNotificationCenterStore.getState().panelAnchor).toBe(document.body);
		expect(mockPushPath).not.toHaveBeenCalled();
		expect(setRead).not.toHaveBeenCalled();
		await act(async () => open(item));
		expect(mockPushPath).toHaveBeenCalledWith(item.target.href);
		expect(setRead).not.toHaveBeenCalled();
	});

	test.each<[string, string, number, boolean]>([
		["/cards", "/cards", 404, false],
		["/cards", "/cards", 0, true],
		["/cards", "/cards/intro", 0, true],
		["/cards", "/cards/intro", 404, false],
		["/cards", "/cards-archive/intro", 0, false],
		["/cards/intro", "/cards/intro", 0, true],
		["/cards/intro", "/cards/other", 0, false],
		["/cards/intro", "/cards/intro", 404, false],
		["/cards-archive", "/cards-archive", 0, false],
	])("waits for %s to load %s with status %s before marking read", async (path, loaded, errorCode, read) => {
		jest.spyOn(FetchService, "fetch").mockResolvedValue({
			ok: true,
			json: async () => ({ items: [item] }),
		} as FetchResponse<unknown>);
		mockBasePath = "/help";
		mockRoute = "/help/cards/old";
		mockPage = { pathname: "/cards/old", requestedPath: "/cards/old" };
		const { open, rerender } = render();
		await act(async () => open(item));
		expect(setRead).not.toHaveBeenCalled();
		mockRoute = mockBasePath + path;
		rerender();
		expect(setRead).not.toHaveBeenCalled();
		mockPage = { pathname: loaded, requestedPath: path, errorCode };
		rerender();
		expect(setRead.mock.calls).toEqual(read ? [[[item.id], true]] : []);
	});

	test("shows an open error and lets the user retry a module action after it fails", async () => {
		const reply = { ...item, target: { kind: "discussion", href: "/cards/intro" } };
		jest.spyOn(FetchService, "fetch").mockResolvedValue({
			ok: true,
			json: async () => ({ items: [reply] }),
		} as FetchResponse<unknown>);
		const action = jest.fn().mockRejectedValueOnce(new Error("not ready")).mockResolvedValueOnce(undefined);
		const unregister = registerNotificationTarget("discussion", action);
		try {
			const { open } = render();
			await act(async () => open(reply));
			expect(setRead).not.toHaveBeenCalled();
			expect(toast).toHaveBeenCalledWith(expect.any(String), { status: "error" });
			await act(async () => open(reply));
			expect(setRead).toHaveBeenCalledWith([reply.id], true);
		} finally {
			unregister();
		}
	});

	test("a successful visibility check with no matching card records loss of access", async () => {
		jest.spyOn(FetchService, "fetch").mockImplementation(
			jest.fn().mockResolvedValue({
				ok: true,
				json: async () => ({ items: [] }),
			}),
		);
		const { open } = render();
		await act(async () => open(item));
		expect(useNotificationCenterStore.getState().unreachable).toEqual({ [item.id]: "noAccess" });
		expect(mockPushPath).not.toHaveBeenCalled();
		expect(setRead).not.toHaveBeenCalled();
	});

	test.each(["complete", "another card", "close", "logout"])(
		"a module opens a reply across a portal remount: %s",
		async (outcome) => {
			const reply = { ...item, target: { kind: "discussion", href: "/cards/intro", params: { reply: "84" } } };
			jest.spyOn(FetchService, "fetch").mockResolvedValue({
				ok: true,
				json: async () => ({ items: [reply] }),
			} as FetchResponse<unknown>);
			let pageLoaded: () => void;
			const ready = new Promise<void>((resolve) => {
				pageLoaded = resolve;
			});
			let navigated: () => void;
			const navigation = new Promise<void>((resolve) => {
				navigated = resolve;
			});
			const focus = jest.fn();
			const unregister = registerNotificationTarget("discussion", async ({ href, params }, signal) => {
				await mockPushPath(href);
				navigated();
				await ready;
				if (!signal.aborted) focus(params.reply);
			});
			try {
				mockRoute = "/";
				mockPage = undefined;
				const home = render();
				let opening: Promise<void>;
				await act(async () => {
					opening = home.open(reply);
					await navigation;
				});
				home.unmount();
				mockRoute = reply.target.href;
				mockPage = { pathname: mockRoute };
				const article = render();
				expect(mockPushPath).toHaveBeenCalledWith(reply.target.href);
				expect(setRead).not.toHaveBeenCalled();
				await act(async () => {
					if (outcome === "another card") await article.open({ ...broadcast, unread: false });
					if (outcome === "close") useNotificationCenterStore.getState().closePanel();
					if (outcome === "logout") useNotificationCenterStore.getState().reset();
					pageLoaded();
					await opening;
				});
				expect(focus.mock.calls).toEqual(outcome === "complete" ? [["84"]] : []);
				expect(setRead.mock.calls).toEqual(outcome === "complete" ? [[[reply.id], true]] : []);
			} finally {
				unregister();
			}
		},
	);

	test("keeps the pending read when entering a catalog from the portal home page remounts the center", async () => {
		jest.spyOn(FetchService, "fetch").mockResolvedValue({
			ok: true,
			json: async () => ({ items: [item] }),
		} as FetchResponse<unknown>);
		mockRoute = "/";
		mockPage = undefined;
		const home = render();
		await act(async () => home.open(item));
		home.unmount();
		mockRoute = "/cards";
		mockPage = { pathname: "/cards/intro", requestedPath: "cards" };
		render();
		expect(setRead.mock.calls).toEqual([[[item.id], true]]);
	});
});

describe("useSummaryPolling", () => {
	beforeEach(() => {
		jest.useFakeTimers();
		jest.mocked(showNotificationPopup).mockClear();
		useNotificationCenterStore.setState(useNotificationCenterStore.getInitialState());
	});

	afterEach(() => jest.useRealTimers());

	test("switching organizations discards the previous inbox page and its popup", async () => {
		let finish!: (value: { items: NotificationItem[]; nextCursor: null }) => void;
		const first = {
			summary: async () => ({ latestUnreadId: 9, unreadObjects: [], actionRequired: 0 }),
			history: () =>
				new Promise((resolve) => {
					finish = resolve;
				}),
			actionRequired: async () => ({ items: [] }),
		};
		const second = {
			summary: async () => ({ latestUnreadId: 0, unread: 0, unreadObjects: [], actionRequired: 0 }),
		};
		const store = useNotificationCenterStore.getState;
		store().setClient(first as unknown as NotificationCenterClient, "org-a/reader");
		useNotificationCenterStore.setState({ lastDeliveryPosition: 1 });
		const open = { current: jest.fn() };
		renderHook(() => useSummaryPolling(true, open));
		await act(() => jest.advanceTimersByTimeAsync(0));
		await act(async () => {
			store().setClient(second as unknown as NotificationCenterClient, "org-b/reader");
		});
		await act(async () => {
			finish({ items: [broadcast], nextCursor: null });
		});
		expect(showNotificationPopup).not.toHaveBeenCalled();
		expect(store().lastDeliveryPosition).toBe(0);
		expect(store().items).toEqual([]);
	});

	test("receives an old invitation after a worker outage without replaying its toast", async () => {
		const connect = jest.spyOn(useGesEventsSocketStore.getState(), "connect").mockImplementation(() => {});
		const listeners = jest.spyOn(gesEventsSocket, "on");
		useNotificationCenterStore.setState({ panelAnchor: document.body });
		try {
			renderHook(() => useNotificationSocket(true, { current: jest.fn() }));
			const onItem = listeners.mock.calls.find(([event]) => event === NOTIFICATION_ITEM_EVENT)[1];
			const invite = {
				...broadcast,
				type: "module.published",
				requirement: "read",
				requirementState: undefined,
				publisherKind: "catalog.shared",
			};
			await act(async () => {
				onItem({ ...invite, id: 1, createdAt: new Date(Date.now() - 5_000).toISOString() });
				jest.advanceTimersByTime(3 * POLL_INTERVAL);
				onItem({ ...invite, id: 2, createdAt: new Date(Date.now() - 3 * POLL_INTERVAL).toISOString() });
				onItem({ ...invite, id: 3, createdAt: new Date().toISOString() });
			});
			expect(useNotificationCenterStore.getState().items.map((row) => row.id)).toEqual([3, 2, 1]);
			expect(jest.mocked(showNotificationPopup).mock.calls.map(([row]) => row.id)).toEqual([3]);
		} finally {
			listeners.mockRestore();
			connect.mockRestore();
		}
	});

	test("a newer socket popup does not hide an earlier mail-only card from the next history poll", async () => {
		const mail: NotificationItem = {
			...broadcast,
			id: 2,
			type: "article.changed",
			requirement: "read",
			requirementState: null,
			showPopup: false,
		};
		const app = { ...mail, id: 3, showPopup: true };
		const summary = jest
			.fn()
			.mockResolvedValue({ latestUnreadId: 1, unread: 0, unreadObjects: [], actionRequired: 0 });
		const client = {
			summary,
			history: jest.fn(async () => ({ items: [app, mail] })),
		};
		useNotificationCenterStore.setState({
			client: client as unknown as NotificationCenterClient,
			panelAnchor: document.body,
		});
		const connect = jest.spyOn(useGesEventsSocketStore.getState(), "connect").mockImplementation(() => {});
		const listeners = jest.spyOn(gesEventsSocket, "on");
		const open = { current: jest.fn() };
		try {
			renderHook(() => {
				useSummaryPolling(true, open);
				useNotificationSocket(true, open);
			});
			await act(() => jest.advanceTimersByTimeAsync(0));
			summary.mockResolvedValue({ latestUnreadId: 3, unread: 2, unreadObjects: [], actionRequired: 0 });
			const onItem = listeners.mock.calls.find(([event]) => event === NOTIFICATION_ITEM_EVENT)[1];
			await act(async () => {
				onItem(app);
			});
			await act(() => jest.advanceTimersByTimeAsync(POLL_INTERVAL * 2));
			expect(useNotificationCenterStore.getState().items.map(({ id }) => id)).toEqual([3, 2]);
			expect(useNotificationCenterStore.getState().summary.unread).toBe(2);
			expect(client.history).toHaveBeenCalledTimes(1);
			expect(jest.mocked(showNotificationPopup).mock.calls.map(([item]) => item.id)).toEqual([3]);
		} finally {
			listeners.mockRestore();
			connect.mockRestore();
		}
	});
	test.each([true, false])("syncs across a mail-only first page with the center open=%s", async (isOpen) => {
		const items = Array.from({ length: 31 }, (_, i) => ({
			...broadcast,
			id: 32 - i,
			type: "article.changed",
			requirement: "read",
			requirementState: null,
			showPopup: false,
		}));
		items[30].showPopup = !isOpen;
		const history = jest
			.fn()
			.mockResolvedValueOnce({ items: items.slice(0, 30), nextCursor: "3" })
			.mockResolvedValueOnce({ items: items.slice(30), nextCursor: null });
		const client = {
			summary: async () => ({ latestUnreadId: 32, unread: 31, actionRequired: 0, unreadObjects: [] }),
			history,
		};
		useNotificationCenterStore.setState({
			client: client as unknown as NotificationCenterClient,
			panelAnchor: isOpen ? document.body : null,
			lastDeliveryPosition: 1,
		});
		const open = { current: jest.fn() };
		renderHook(() => useSummaryPolling(true, open));
		await act(() => jest.advanceTimersByTimeAsync(POLL_INTERVAL));
		expect(history.mock.calls).toEqual([["arrivals"], ["arrivals", "3"]]);
		expect(useNotificationCenterStore.getState().items.map(({ id }) => id)).toEqual(
			isOpen ? items.map(({ id }) => id) : [],
		);
		expect(useNotificationCenterStore.getState().lastDeliveryPosition).toBe(32);
		expect(jest.mocked(showNotificationPopup).mock.calls.map(([item]) => item.id)).toEqual(
			isOpen ? [] : [items[30].id],
		);
	});
	test("a closed panel fetches only enough for three popups and can still open and page through the backlog", async () => {
		const items = Array.from({ length: 3_000 }, (_, index) => ({
			...broadcast,
			id: 3_001 - index,
			requirement: "read" as const,
			requirementState: null,
		}));
		const history = jest.fn(async (_tab: string, cursor?: string) => {
			const start = cursor ? items.findIndex((item) => item.id === Number(cursor)) + 1 : 0;
			const page = items.slice(start, start + 30);
			return { items: page, nextCursor: start + page.length < items.length ? String(page.at(-1).id) : null };
		});
		const client = {
			history,
			summary: async () => ({ latestUnreadId: 3_001, unread: 3_000, unreadObjects: [], actionRequired: 0 }),
		};
		useNotificationCenterStore.setState({
			client: client as unknown as NotificationCenterClient,
			lastDeliveryPosition: 1,
		});
		const open = { current: jest.fn() };
		renderHook(() => useSummaryPolling(true, open));
		await act(() => jest.advanceTimersByTimeAsync(POLL_INTERVAL));
		expect(history.mock.calls).toEqual([["arrivals"]]);
		expect(jest.mocked(showNotificationPopup).mock.calls.map(([item]) => item.id)).toEqual([3_001, 3_000, 2_999]);
		const store = useNotificationCenterStore.getState;
		await act(async () => store().openPanel(document.body));
		await act(async () => store().loadMore());
		expect(store().items).toEqual(items.slice(0, 60));
		expect(store().nextCursor).toBe(String(items[59].id));
	});

	test.each([
		[false, false],
		[false, true],
		[true, false],
		[true, true],
	])(
		"delivers a partial page and retries without duplicates (panel open=%s, new arrival=%s)",
		async (isOpen, arrived) => {
			const item = (id: number, showPopup: boolean) => ({
				...broadcast,
				id,
				showPopup,
				requirement: "read" as const,
				requirementState: null,
			});
			const first = [item(7, true), item(6, false)];
			const older = [item(5, false), item(4, true)];
			const newer = item(8, true);
			let retry = false;
			const history = jest.fn(async (_tab: string, cursor?: string) => {
				if (cursor) return retry ? { items: older, nextCursor: null } : null;
				return { items: retry && arrived ? [newer, ...first] : first, nextCursor: "6" };
			});
			const client = {
				history,
				summary: async () => ({
					latestUnreadId: retry && arrived ? 8 : 7,
					unreadObjects: [],
					actionRequired: 0,
				}),
			};
			useNotificationCenterStore.setState({
				client: client as unknown as NotificationCenterClient,
				panelAnchor: isOpen ? document.body : null,
				lastDeliveryPosition: 1,
			});
			const open = { current: jest.fn() };
			renderHook(() => useSummaryPolling(true, open));
			await act(() => jest.advanceTimersByTimeAsync(0));
			const store = useNotificationCenterStore.getState;
			const shown = () => jest.mocked(showNotificationPopup).mock.calls.map(([item]) => item.id);
			expect(shown()).toEqual([7]);
			expect(store().lastDeliveryPosition).toBe(1);
			expect(store().items).toEqual(isOpen ? first : []);
			retry = true;
			await act(() => jest.advanceTimersByTimeAsync(POLL_INTERVAL * 2));
			expect(history.mock.calls).toEqual([
				["arrivals"],
				["arrivals", "6"],
				...(arrived ? [["arrivals"]] : []),
				["arrivals", "6"],
			]);
			expect(shown()).toEqual(arrived ? [7, 8, 4] : [7, 4]);
			expect(store().lastDeliveryPosition).toBe(arrived ? 8 : 7);
			expect(store().items).toEqual(isOpen ? [...(arrived ? [newer] : []), ...first, ...older] : []);
		},
	);

	test("adds a mail-only card to the open inbox once, without a popup", async () => {
		const item: NotificationItem = {
			...broadcast,
			type: "article.changed",
			requirement: "read",
			requirementState: null,
			showPopup: false,
		};
		const client = {
			summary: async () => ({ unread: 1, actionRequired: 0, latestUnreadId: item.id, unreadObjects: [] }),
			history: async () => ({ items: [item] }),
		};
		useNotificationCenterStore.setState({
			client: client as unknown as NotificationCenterClient,
			panelAnchor: document.body,
			lastDeliveryPosition: item.id - 1,
		});
		const open = { current: jest.fn() };
		renderHook(() => useSummaryPolling(true, open));
		await act(() => jest.advanceTimersByTimeAsync(0));
		expect(useNotificationCenterStore.getState().items).toEqual([item]);
		await act(() => jest.advanceTimersByTimeAsync(POLL_INTERVAL));
		expect(useNotificationCenterStore.getState().items).toEqual([item]);
		expect(showNotificationPopup).not.toHaveBeenCalled();
	});
});
