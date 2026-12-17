import usePendingOpen from "@ext/enterprise/notifications/center/hooks/usePendingOpen";
import type NotificationCenterClient from "@ext/enterprise/notifications/center/logic/NotificationCenterClient";
import { savePendingOpen, usePendingNotificationOpen } from "@ext/enterprise/notifications/center/logic/pendingOpen";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import type { NotificationItem } from "@ext/enterprise/notifications/center/types";
import { act, renderHook, waitFor } from "@testing-library/react";

let mockStatus: string | undefined;
const mockOperation = jest.fn();
jest.mock("@core-ui/Operations/useOperation", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (...args: unknown[]) => {
		mockOperation(...args);
		return mockStatus ? { status: mockStatus } : null;
	},
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	current: () => ({ path: "workspace" }),
}));

const item: NotificationItem = {
	id: 1,
	type: "article.changed",
	category: "content",
	title: "Procedure",
	resourceId: "bank/procedures",
	path: "procedure.md",
	objectsCount: 1,
	reason: "catalog_subscription",
	moreReasons: [],
	requirement: "read",
	unread: true,
	createdAt: "2026-11-19T10:00:00Z",
};
const pending = { catalogName: "procedures", item };
const resolve = jest.fn();
const open = { current: jest.fn(async () => {}) };

beforeEach(() => {
	sessionStorage.clear();
	usePendingNotificationOpen.setState({ value: null });
	useNotificationCenterStore.setState({
		...useNotificationCenterStore.getInitialState(),
		client: { resolve } as unknown as NotificationCenterClient,
	});
	mockStatus = undefined;
	mockOperation.mockClear();
	resolve.mockReset();
	open.current.mockClear();
});

test("a clone started from another article opens the notification after completion", async () => {
	const { rerender } = renderHook(() => usePendingOpen(true, open));
	resolve.mockResolvedValue({ kind: "catalogNotLoaded", catalogName: "procedures" });
	await act(async () => savePendingOpen(pending));
	expect(open.current).not.toHaveBeenCalled();
	mockStatus = "running";
	rerender();
	resolve.mockResolvedValue({ kind: "article", pathname: "/procedures/procedure" });
	mockStatus = "done";
	rerender();
	await waitFor(() => expect(open.current).toHaveBeenCalledTimes(1));
	expect(open.current).toHaveBeenCalledWith(item);
	expect(mockOperation).toHaveBeenCalledWith("clone", '["workspace","procedures"]');
	expect(usePendingNotificationOpen.getState().value).toBeNull();
	expect(sessionStorage.getItem("notifications.pending-open")).toBeNull();
	rerender();
	expect(open.current).toHaveBeenCalledTimes(1);
});

test.each(["running", "queued", "error", "cancelled"])(
	"a %s clone does not open or consume the notification",
	async (status) => {
		savePendingOpen(pending);
		mockStatus = status;
		renderHook(() => usePendingOpen(true, open));
		await act(async () => {});
		expect(resolve).not.toHaveBeenCalled();
		expect(open.current).not.toHaveBeenCalled();
		expect(usePendingNotificationOpen.getState().value).toEqual(pending);
	},
);

test("a completed catalog is reopened after the notification center remounts", async () => {
	savePendingOpen(pending);
	resolve.mockResolvedValue({ kind: "article", pathname: "/procedures/procedure" });
	renderHook(() => usePendingOpen(true, open));
	await waitFor(() => expect(open.current).toHaveBeenCalledWith(item));
});

test("unmounting while resolving prevents a late navigation", async () => {
	let finish: (value: unknown) => void;
	resolve.mockReturnValue(
		new Promise((done) => {
			finish = done;
		}),
	);
	savePendingOpen(pending);
	const { unmount } = renderHook(() => usePendingOpen(true, open));
	unmount();
	await act(async () => finish({ kind: "article", pathname: "/procedures/procedure" }));
	expect(open.current).not.toHaveBeenCalled();
	expect(usePendingNotificationOpen.getState().value).toEqual(pending);
});

test("a signed-out notification center neither watches nor opens a pending catalog", async () => {
	savePendingOpen(pending);
	renderHook(() => usePendingOpen(false, open));
	await act(async () => {});
	expect(mockOperation).toHaveBeenCalledWith("clone", null);
	expect(resolve).not.toHaveBeenCalled();
});
