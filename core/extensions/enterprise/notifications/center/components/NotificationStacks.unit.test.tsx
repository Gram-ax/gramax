import DateUtils from "@core-ui/utils/dateUtils";
import NotificationCard from "@ext/enterprise/notifications/center/components/NotificationCard";
import NotificationStacks, {
	type RenderCard,
} from "@ext/enterprise/notifications/center/components/NotificationStacks";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/NotificationCenterStore";
import { reasonOf } from "@ext/enterprise/notifications/center/notificationTexts";
import type { NotificationItem } from "@ext/enterprise/notifications/center/types";
import t from "@ext/localization/locale/translate";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";

const item = (id: number, overrides: Partial<NotificationItem> = {}): NotificationItem => ({
	id,
	type: "article.changed",
	category: "content",
	title: `Article ${id}`,
	objectsCount: 1,
	actor: "Иван Петров",
	resourceId: "bank/cards",
	reason: "addressee",
	moreReasons: [],
	requirement: "read",
	groupKey: `bank/cards:${id}.md`,
	unread: true,
	createdAt: "2026-10-21T10:00:00.000Z",
	...overrides,
});

describe("NotificationStacks", () => {
	test("a notification without an author stands alone, with no empty header", () => {
		const { container } = render(
			<NotificationStacks
				by="actor"
				card={(i) => <div key={i.id}>{i.title}</div>}
				items={[item(1, { actor: undefined })]}
			/>,
		);

		expect(screen.getByText("Article 1")).toBeTruthy();
		expect(container.querySelector("button")).toBeNull();
	});

	test("a single notification of an author carries the author inside its card", () => {
		const card = jest.fn<ReactNode, Parameters<RenderCard>>((i) => <div key={i.id}>{i.title}</div>);
		render(<NotificationStacks by="actor" card={card} items={[item(1)]} />);

		expect(card).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), { title: "Иван Петров" });
	});

	test("a collapsed stack shows its newest notification and unfolds the rest on the header", () => {
		render(
			<TooltipProvider>
				<NotificationStacks
					by="actor"
					card={(i) => <div key={i.id}>{i.title}</div>}
					items={[item(2), item(1)]}
				/>
			</TooltipProvider>,
		);
		expect(screen.getByText("Article 2")).toBeTruthy();
		expect(screen.queryByText("Article 1")).toBeNull();

		fireEvent.click(screen.getByRole("button", { expanded: false }));

		expect(screen.getByText("Article 1")).toBeTruthy();
	});
});

describe("NotificationCard", () => {
	test("the due date of a pending notification is a date of its own, not glued into the label", () => {
		const dueAt = "2026-10-20T10:00:00.000Z";
		render(
			<TooltipProvider>
				<NotificationCard
					item={item(1, { requirement: "ack", requirementState: "pending", dueAt })}
					onOpen={jest.fn()}
				/>
			</TooltipProvider>,
		);

		expect(screen.getByText(DateUtils.formatDate(dueAt, { day: "2-digit", month: "2-digit" }))).toBeTruthy();
	});

	test("only the card the store points at shows why it came", () => {
		useNotificationCenterStore.setState({ reasonShownFor: 2, unreachable: { 1: "noAccess" } });
		render(
			<TooltipProvider>
				<NotificationCard item={item(1)} onOpen={jest.fn()} />
				<NotificationCard item={item(2)} onOpen={jest.fn()} />
			</TooltipProvider>,
		);

		expect(screen.getAllByText(reasonOf(item(2)))).toHaveLength(1);
		expect(screen.getByText(t("notifications.center.no-access"))).toBeTruthy();
	});
});
