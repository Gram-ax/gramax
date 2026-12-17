import { NotificationListRow } from "@ext/enterprise/notifications/center/components/NotificationListRow";
import type { NotificationListRow as ListRow } from "@ext/enterprise/notifications/center/logic/notificationListRows";
import type { NotificationItem } from "@ext/enterprise/notifications/center/types";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";

const item = (id: number): NotificationItem => ({
	id,
	type: "article.changed",
	category: "content",
	title: `Article ${id}`,
	objectsCount: 1,
	actor: "Editor",
	reason: "addressee",
	moreReasons: [],
	requirement: "read",
	unread: false,
	createdAt: "2026-11-17T10:00:00Z",
});

describe("NotificationListRow stack focus", () => {
	test.each([
		[false, true],
		[true, false],
	])("keeps the same focused header when expanded changes from %s to %s", (before, after) => {
		const onToggle = jest.fn();
		const onOpen = jest.fn();
		const view = (expanded: boolean) => {
			const row: ListRow = {
				type: "stack",
				key: "actor:today:Editor",
				stackKey: "actor:today:Editor",
				expanded,
				stack: { key: "Editor", title: "Editor", items: [item(2), item(1)] },
			};
			return (
				<TooltipProvider>
					<NotificationListRow onOpen={onOpen} onToggle={onToggle} row={row} />
				</TooltipProvider>
			);
		};
		const { container, rerender } = render(view(before));
		const header = screen.getByRole("button", { expanded: before });
		act(() => header.focus());
		fireEvent.click(header);
		expect(onToggle).toHaveBeenCalledWith("actor:today:Editor");
		rerender(view(after));
		expect(screen.getByRole("button", { expanded: after })).toBe(header);
		expect(document.activeElement).toBe(header);
		expect(onOpen).not.toHaveBeenCalled();
		expect(container.querySelector('[data-notification-id="2"]')).toBeTruthy();
		expect(container.querySelector('[data-notification-id="1"]')).toBeNull();
	});
});
