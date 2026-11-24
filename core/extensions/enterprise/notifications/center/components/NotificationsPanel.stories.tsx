import NotificationsPanel from "@ext/enterprise/notifications/center/components/NotificationsPanel";
import type NotificationCenterClient from "@ext/enterprise/notifications/center/NotificationCenterClient";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/NotificationCenterStore";
import { useNotificationsViewStore } from "@ext/enterprise/notifications/center/NotificationsViewStore";
import type { NotificationsGrouping } from "@ext/enterprise/notifications/center/notificationCenterLogic";
import type {
	NotificationItem,
	NotificationsPage,
	NotificationsSummary,
	NotificationsTab,
} from "@ext/enterprise/notifications/center/types";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Avatar, AvatarFallback } from "@ui-kit/Avatar";
import { useRef } from "react";
import { userEvent, within } from "storybook/test";

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const daysAgo = (days: number) => hoursAgo(days * 24);

const item = (id: number, overrides: Partial<NotificationItem>): NotificationItem => ({
	id,
	type: "article.changed",
	category: "content",
	title: "Введение",
	objectsCount: 1,
	actor: "Иван Петров",
	catalogTitle: "Editor",
	resourceId: "gramax-test/editor",
	path: "index.md",
	reason: "addressee",
	moreReasons: [],
	requirement: "read",
	groupKey: `gramax-test/editor:${id}`,
	unread: true,
	createdAt: hoursAgo(1),
	...overrides,
});

const TARIFFS = { actor: "Мария Сидорова", catalogTitle: "Тарифы", resourceId: "bank/tariffs" };

const UNREAD: NotificationItem[] = [
	item(15, {
		type: "broadcast",
		title: "Новые тарифы по карте «Жизнь»",
		requirement: "ack",
		requirementState: "pending",
		dueAt: hoursAgo(-48),
	}),
	item(9, {}),
	item(8, { type: "comment.reply", category: "comments", actor: "Мария Сидорова", createdAt: hoursAgo(2) }),
	item(7, { type: "mention.article", createdAt: hoursAgo(3) }),
	item(6, {
		type: "review.assigned",
		category: "review",
		title: "Обновление тарифов",
		actor: "Мария Сидорова",
		catalogTitle: "Тарифы",
		resourceId: "bank/tariffs",
		createdAt: hoursAgo(5),
	}),
	item(4, { type: "broadcast", title: "Правила внутреннего распорядка", createdAt: hoursAgo(26) }),
	item(3, { title: "Лимиты по картам", actor: "Мария Сидорова", deleted: true, createdAt: hoursAgo(28) }),
	item(13, { ...TARIFFS, type: "comment.reply", category: "comments", title: "Комиссии", createdAt: daysAgo(3) }),
	item(12, { ...TARIFFS, title: "Лимиты по картам", actor: "Иван Петров", createdAt: daysAgo(4) }),
	item(11, { type: "mention.article", title: "Быстрый старт", createdAt: daysAgo(12) }),
	item(1, {
		title: "Старое уведомление первой версии",
		actor: undefined,
		catalogTitle: undefined,
		resourceId: undefined,
		path: undefined,
		articleUrl: "https://gramax.local/-/editor/index",
		createdAt: daysAgo(20),
	}),
	item(10, { ...TARIFFS, title: "Тарифы на 2026 год", createdAt: daysAgo(45) }),
];

const READ: NotificationItem[] = [
	item(5, { title: "Editor", objectsCount: 3, unread: false, createdAt: hoursAgo(25) }),
	item(2, { type: "catalog.created", title: "Editor", unread: false, createdAt: hoursAgo(50) }),
];

const fakeClient = (pages: Record<NotificationsTab, NotificationItem[]>) =>
	({
		history: async (tab: NotificationsTab): Promise<NotificationsPage> => ({ items: pages[tab], nextCursor: null }),
		summary: async () => null,
		filterOptions: async () => ({
			actors: [
				{ mail: "ivan.petrov@test.com", name: "Иван Петров" },
				{ mail: "maria.sidorova@test.com", name: "Мария Сидорова" },
			],
			catalogs: [
				{ resourceId: "gramax-test/editor", title: "Editor" },
				{ resourceId: "bank/tariffs", title: "Тарифы" },
			],
		}),
		markRead: async () => true,
		markAllRead: async () => true,
	}) as unknown as NotificationCenterClient;

const PARAGRAPH =
	"Тарифы по картам меняются с первого числа. Лимиты на снятие наличных пересчитываются по новому курсу, а комиссия за перевод в другой банк остается прежней.";

const FRAGMENTS = Array.from({ length: 8 }, (_, i) => `Фрагмент с комментарием ${i + 1}`);

/** Glass is judged by what it blurs: an article with comments, as under the comments panel. */
const ArticleBehind = () => (
	<div className="absolute inset-0 space-y-4 p-6 pt-20 text-lg">
		{FRAGMENTS.map((fragment) => (
			<p key={fragment}>
				{PARAGRAPH}{" "}
				<span className="border-b-2 border-[var(--color-comment-border)] bg-[var(--color-comment-tint)] text-[var(--color-comment-fg)]">
					{fragment}
				</span>{" "}
				<span className="text-status-info">ссылка на статью</span>.
			</p>
		))}
	</div>
);

/** The avatar of the top menu; the panel opens at it, as from the avatar menu. */
const PanelAtAvatar = ({
	client,
	summary,
	grouping = "none",
}: {
	client: NotificationCenterClient;
	summary: NotificationsSummary;
	grouping?: NotificationsGrouping;
}) => {
	const opened = useRef(false);
	if (useNotificationsViewStore.getState().grouping !== grouping) useNotificationsViewStore.setState({ grouping });
	if (useNotificationCenterStore.getState().client !== client)
		useNotificationCenterStore.setState({ ...useNotificationCenterStore.getInitialState(), client, summary });

	return (
		<div className="flex h-[52rem] items-start justify-end p-6">
			<ArticleBehind />
			<span
				className="relative inline-flex"
				ref={(avatar) => {
					if (!avatar || opened.current) return;
					opened.current = true;
					useNotificationCenterStore.getState().openPanel(avatar);
				}}
			>
				<Avatar size="sm">
					<AvatarFallback uniqueId="workspace-owner@test.com">WO</AvatarFallback>
				</Avatar>
			</span>
			<NotificationsPanel onOpen={() => {}} />
		</div>
	);
};

const withUnread = fakeClient({ unread: UNREAD, all: [...UNREAD, ...READ] });
const allRead = fakeClient({ unread: [], all: READ });

/** The notification center opened from the avatar menu: unread first, the filter switches to all. */
const meta = {
	title: "core/extensions/enterprise/notifications/center/NotificationsPanel",
	component: PanelAtAvatar,
	parameters: { layout: "fullscreen" },
	args: {
		client: withUnread,
		summary: { unread: UNREAD.length, actionRequired: 0, unreadObjects: [], latestUnreadId: null },
	},
} satisfies Meta<typeof PanelAtAvatar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Unread: Story = { name: "Непрочитанные" };

export const AllRead: Story = {
	name: "Все прочитано",
	args: { client: allRead, summary: { unread: 0, actionRequired: 0, unreadObjects: [], latestUnreadId: null } },
};

export const StackedByCatalog: Story = {
	name: "Стопки по каталогу",
	args: { client: fakeClient({ unread: UNREAD, all: [...UNREAD, ...READ] }), grouping: "catalog" },
};

export const StackedByAuthor: Story = {
	name: "Стопки по автору",
	args: { client: fakeClient({ unread: UNREAD, all: [...UNREAD, ...READ] }), grouping: "actor" },
};

export const FilterOpen: Story = {
	name: "Фильтр открыт",
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		await userEvent.click(await page.findByRole("button", { name: /Фильтры|Filters/ }));
	},
};
