import {
	NotificationsAvatarBadge,
	NotificationsMenuItem,
} from "@ext/enterprise/notifications/center/components/NotificationsMenu";
import type NotificationCenterClient from "@ext/enterprise/notifications/center/logic/NotificationCenterClient";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import { act, render, screen } from "@testing-library/react";

// Radix draws no menu content without its trigger in jsdom: the item is a plain button here.
jest.mock("@ui-kit/Dropdown", () => {
	const { createElement } = require("react");
	return {
		// biome-ignore lint/style/useNamingConvention: jest module-factory flag
		__esModule: true,
		DropdownMenuItem: ({ onSelect, ...props }: { onSelect: () => void }) =>
			createElement("button", { ...props, onClick: onSelect }),
		DropdownMenuLabel: (props: object) => createElement("div", props),
	};
});

const runCenter = (unread: number, actionRequired = 0) =>
	act(() =>
		useNotificationCenterStore.setState({
			client: {
				history: async () => ({ items: [], nextCursor: null }),
			} as unknown as NotificationCenterClient,
			summary: { unread, actionRequired, unreadObjects: [], latestUnreadId: null },
		}),
	);

const avatar = document.createElement("span");

const renderMenuItem = () => render(<NotificationsMenuItem anchor={{ current: avatar }} />);

describe("NotificationsMenu", () => {
	beforeEach(() => {
		useNotificationCenterStore.setState(useNotificationCenterStore.getInitialState());
	});

	test("starting the inbox preserves focus on the existing account button", () => {
		render(
			<NotificationsAvatarBadge>
				<button type="button">Account</button>
			</NotificationsAvatarBadge>,
		);
		const trigger = screen.getByRole("button", { name: "Account" });
		trigger.focus();
		runCenter(1);
		expect(document.activeElement).toBe(trigger);
		expect(screen.getByRole("button", { name: "Account" })).toBe(trigger);
	});

	test("the avatar counts unread notifications", () => {
		runCenter(3, 2);
		render(<NotificationsAvatarBadge>avatar</NotificationsAvatarBadge>);

		expect(screen.getByTestId("notifications-avatar-counter").textContent).toBe("3");
	});

	test("more than 99 is shown as 99+ on the avatar and in the menu", () => {
		runCenter(100);
		render(<NotificationsAvatarBadge>avatar</NotificationsAvatarBadge>);
		renderMenuItem();

		expect(screen.getByTestId("notifications-avatar-counter").textContent).toBe("99+");
		expect(screen.getByTestId("notifications-menu-item").textContent).toContain("99+");
	});

	test("nothing is drawn on the avatar when all is read", () => {
		runCenter(0);
		render(<NotificationsAvatarBadge>avatar</NotificationsAvatarBadge>);

		expect(screen.queryByTestId("notifications-avatar-counter")).toBeNull();
	});

	test("without a running center there is neither a counter nor a menu item", () => {
		act(() =>
			useNotificationCenterStore.setState({
				summary: { unread: 4, actionRequired: 0, unreadObjects: [], latestUnreadId: null },
			}),
		);
		render(<NotificationsAvatarBadge>avatar</NotificationsAvatarBadge>);
		renderMenuItem();

		expect(screen.queryByTestId("notifications-avatar-counter")).toBeNull();
		expect(screen.queryByTestId("notifications-menu-item")).toBeNull();
	});

	test("the menu item opens the panel next to the avatar of its menu", () => {
		runCenter(1);
		renderMenuItem();

		act(() => screen.getByTestId("notifications-menu-item").click());

		expect(useNotificationCenterStore.getState().panelAnchor).toBe(avatar);
	});
});
