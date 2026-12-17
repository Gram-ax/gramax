import NotificationsPanel from "@ext/enterprise/notifications/center/components/NotificationsPanel";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import t from "@ext/localization/locale/translate";
import { act, fireEvent, render, screen } from "@testing-library/react";

jest.mock("@ui-kit/Popover", () => ({
	Popover: ({ children }: { children: React.ReactNode }) => <>{children}</>,
	PopoverAnchor: () => null,
	PopoverContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock("@ext/enterprise/notifications/center/components/NotificationsReadAll", () => () => null);
jest.mock("@ext/enterprise/notifications/center/components/NotificationsView", () => () => null);
jest.mock("@ext/enterprise/notifications/center/components/Filters/NotificationsFilter", () => () => null);
jest.mock("@ext/enterprise/notifications/center/components/NotificationsList", () => () => (
	<div>Cached notifications</div>
));

describe("NotificationsPanel loading errors", () => {
	beforeEach(() => {
		useNotificationCenterStore.setState(useNotificationCenterStore.getInitialState());
	});

	test("explains and retries an older page error while keeping cached items", () => {
		const retryHistory = jest.fn();
		useNotificationCenterStore.setState({
			status: "error",
			panelAnchor: document.createElement("span"),
			items: [{ id: 9 } as never],
			nextCursor: "next",
			retryHistory,
		});
		render(<NotificationsPanel onOpen={jest.fn()} />);
		expect(screen.getByRole("alert").textContent).toBe(t("notifications.center.older-error"));
		expect(screen.getByText("Cached notifications")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: t("settings-empty.retry") }));
		expect(retryHistory).toHaveBeenCalledTimes(1);
	});

	test("shows loading alongside cached cards", () => {
		useNotificationCenterStore.setState({ status: "loading", items: [{ id: 9 } as never] });
		render(<NotificationsPanel onOpen={jest.fn()} />);
		const search = screen.getByRole("textbox", { name: t("notifications.center.search-label") });
		expect(search.getAttribute("placeholder")).toBe(t("notifications.center.search-placeholder"));
		expect(screen.getByRole("status").textContent).toContain(t("notifications.center.loading"));
		expect(screen.getByText("Cached notifications")).toBeTruthy();
		act(() => useNotificationCenterStore.setState({ status: "idle" }));
		expect(screen.queryByRole("status")).toBeNull();
	});

	test("does not present a successful refresh as an error", () => {
		useNotificationCenterStore.setState({
			panelAnchor: document.createElement("span"),
			items: [{ id: 9 } as never],
		});
		render(<NotificationsPanel onOpen={jest.fn()} />);
		expect(screen.queryByRole("alert")).toBeNull();
	});
});
