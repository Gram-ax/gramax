import NotificationCard from "@ext/enterprise/notifications/center/components/NotificationCard";
import NotificationStacks, {
	type RenderCard,
} from "@ext/enterprise/notifications/center/components/NotificationStacks";
import type NotificationCenterClient from "@ext/enterprise/notifications/center/logic/NotificationCenterClient";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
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
	beforeEach(() => useNotificationCenterStore.setState(useNotificationCenterStore.getInitialState()));

	test.each([true, false])("a broadcast uses the ordinary unread indicator (%s)", (unread) => {
		render(
			<TooltipProvider>
				<NotificationCard item={item(1, { type: "broadcast", unread })} onOpen={jest.fn()} />
			</TooltipProvider>,
		);
		expect(!!screen.queryByTestId("notification-unread")).toBe(unread);
	});

	test("a comment shows the beginning of its text under the author, a change shows none", () => {
		render(
			<TooltipProvider>
				<NotificationCard
					item={item(1, {
						type: "comment.new",
						category: "comments",
						preview: "Не нашла, где открыть вклад",
					})}
					onOpen={jest.fn()}
				/>
				<NotificationCard item={item(2)} onOpen={jest.fn()} />
			</TooltipProvider>,
		);

		expect(screen.getAllByText("Не нашла, где открыть вклад")).toHaveLength(1);
	});

	test.each([false, true])("opens an addressed card without checking its path on render (deleted=%s)", (deleted) => {
		const resolve = jest.fn();
		useNotificationCenterStore.setState({ client: { resolve } as unknown as NotificationCenterClient });
		const row = item(7, { type: "broadcast", path: "gone.md", deleted });
		const onOpen = jest.fn();
		render(
			<TooltipProvider>
				<NotificationCard item={row} onOpen={onOpen} />
			</TooltipProvider>,
		);
		expect(resolve).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: /Article 7/ }));
		expect(onOpen).toHaveBeenCalledWith(row);
	});

	test.each([undefined, "a".repeat(40)])(
		"opens each named article in its delivery context (%s)",
		(publishedCommit) => {
			const articles = [
				{ title: "Tariffs", path: "manual/fees.md" },
				{ title: "Limits", path: "manual/old-limits.md" },
			];
			const row = item(7, {
				type: "broadcast",
				title: "Review procedures",
				requirement: "ack",
				requirementState: "pending",
				publishedCommit,
				publishedArticles: articles,
				objectsCount: articles.length,
				branch: "release/docs",
				path: articles[0].path,
			});
			const onOpen = jest.fn();
			const { container } = render(
				<TooltipProvider>
					<NotificationCard item={row} onOpen={onOpen} />
				</TooltipProvider>,
			);
			expect(container.querySelector('button button, [role="button"] button')).toBeNull();
			for (const { title } of articles) fireEvent.click(screen.getByRole("button", { name: title }));
			fireEvent.click(screen.getByRole("button", { name: row.title }));
			expect(onOpen.mock.calls).toEqual([[row], [{ ...row, path: articles[1].path }], [row]]);
		},
	);

	test("losing access to the first article leaves the other articles available", () => {
		const row = item(7, {
			type: "broadcast",
			title: "Review procedures",
			path: "hidden.md",
			objectsCount: 2,
			publishedArticles: [
				{ path: "hidden.md", title: "Internal" },
				{ path: "public.md", title: "Public" },
			],
		});
		useNotificationCenterStore.setState({ unreachable: { "7:hidden.md": "noAccess" } });
		const onOpen = jest.fn();
		render(
			<TooltipProvider>
				<NotificationCard item={row} onOpen={onOpen} />
			</TooltipProvider>,
		);
		expect((screen.getByRole("button", { name: "Internal" }) as HTMLButtonElement).disabled).toBe(true);
		expect(screen.getByText(t("notifications.center.no-access"))).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Public" }));
		expect(onOpen.mock.calls).toEqual([[{ ...row, path: "public.md" }]]);
	});

	test("the card menu exposes only the read status action without a delivery reason hint", async () => {
		useNotificationCenterStore.setState({ unreachable: { 1: "noAccess" } });
		const overlapping = item(2, { reason: "article_subscription", moreReasons: ["section_subscription"] });
		render(
			<TooltipProvider>
				<NotificationCard item={item(1)} onOpen={jest.fn()} />
				<NotificationCard item={overlapping} onOpen={jest.fn()} />
			</TooltipProvider>,
		);

		expect(screen.getByText(t("notifications.center.no-access"))).toBeTruthy();

		fireEvent.keyDown(screen.getAllByRole("button", { name: t("notifications.center.more") })[1], {
			key: "ArrowDown",
		});
		const menu = await screen.findByRole("menu");
		expect(screen.getByRole("menuitem", { name: t("notifications.center.mark-read") })).toBeTruthy();
		expect(menu.querySelectorAll('[role="separator"]')).toHaveLength(0);
		expect(screen.queryByText("Why did I get this?")).toBeNull();
	});
});
