import {
	badgeCount,
	formatNotificationsCount,
	freshItems,
	groupByPeriod,
	groupIntoStacks,
	mayHaveUnread,
	opensPopup,
	repositoryPath,
	UNREAD_OBJECTS_LIMIT,
} from "@ext/enterprise/notifications/center/logic/notificationCenterLogic";
import type { NotificationItem, NotificationsSummary } from "@ext/enterprise/notifications/center/types";

const item = (id: number, overrides: Partial<NotificationItem> = {}): NotificationItem => ({
	id,
	type: "article.changed",
	category: "content",
	title: `Article ${id}`,
	objectsCount: 1,
	reason: "addressee",
	moreReasons: [],
	requirement: "read",
	unread: true,
	createdAt: "2026-10-21T10:00:00.000Z",
	...overrides,
});

const summary = (overrides: Partial<NotificationsSummary> = {}): NotificationsSummary => ({
	unread: 0,
	actionRequired: 0,
	unreadObjects: [],
	latestUnreadId: null,
	...overrides,
});

describe("formatNotificationsCount", () => {
	test.each([
		[0, ""],
		[1, "1"],
		[99, "99"],
		[100, "99+"],
		[5000, "99+"],
	])("%i → %p", (count, shown) => {
		expect(formatNotificationsCount(count)).toBe(shown);
	});
});

describe("badgeCount", () => {
	test("is the unread plus what waits for an action", () => {
		expect(badgeCount(summary({ unread: 3, actionRequired: 2 }))).toBe(3);
	});

	test("is zero before the first summary", () => {
		expect(badgeCount(null)).toBe(0);
	});
});

describe("repositoryPath", () => {
	test("drops the catalog folder from the workspace path", () => {
		expect(repositoryPath("docs/folder/article.md", "docs", "docs")).toBe("folder/article.md");
	});

	test("drops a catalog folder that lies below the workspace root", () => {
		expect(repositoryPath("team/docs/article.md", "team/docs", "docs")).toBe("article.md");
	});

	test("takes the catalog name when the base path is unknown", () => {
		expect(repositoryPath("docs/article.md", null, "docs")).toBe("article.md");
	});
});

describe("mayHaveUnread", () => {
	test("finds the article among the unread objects of its repository", () => {
		expect(
			mayHaveUnread(summary({ unreadObjects: ["group/docs:folder/article.md"] }), "docs", "folder/article.md"),
		).toBe(true);
	});

	test("does not ask for an article without unread notifications", () => {
		expect(mayHaveUnread(summary({ unreadObjects: ["group/docs:other.md"] }), "docs", "article.md")).toBe(false);
	});

	test("does not take a repository whose name only ends the same", () => {
		expect(mayHaveUnread(summary({ unreadObjects: ["group/my-docs:article.md"] }), "docs", "article.md")).toBe(
			false,
		);
	});

	test("asks without checking when the list is full", () => {
		const unreadObjects = Array.from({ length: UNREAD_OBJECTS_LIMIT }, (_, i) => `group/docs:${i}.md`);
		expect(mayHaveUnread(summary({ unreadObjects }), "docs", "article.md")).toBe(true);
	});
});

describe("freshItems", () => {
	const page = [item(8, { showPopup: false }), item(7), item(6, { unread: false }), item(5), item(4)];

	test("takes the unread ones after the last shown", () => {
		expect(freshItems(page, 4).map((i) => i.id)).toEqual([8, 7, 5]);
	});

	test("takes nothing already shown", () => {
		expect(freshItems(page, 8)).toEqual([]);
	});
});

describe("groupByPeriod", () => {
	test("splits into today, yesterday, the last 7 and 30 days and older, in the order given", () => {
		const now = new Date(2026, 9, 21, 15, 0);
		const at = (day: number, hour = 9) => new Date(2026, 9, day, hour).toISOString();
		const groups = groupByPeriod(
			[
				item(7, { createdAt: at(21, 14) }),
				item(6, { createdAt: at(20, 17) }),
				item(5, { createdAt: at(18) }),
				item(4, { createdAt: at(15) }),
				item(3, { createdAt: at(14) }),
				item(2, { createdAt: at(1) }),
				item(1, { createdAt: new Date(2026, 8, 21).toISOString() }),
			],
			now,
		);
		expect(groups.map(({ period, items }) => [period, items.map((i) => i.id)])).toEqual([
			["today", [7]],
			["yesterday", [6]],
			["last-7-days", [5, 4]],
			["last-30-days", [3, 2]],
			["older", [1]],
		]);
	});
});

describe("groupIntoStacks", () => {
	const cards = item(5, { resourceId: "bank/cards", catalogTitle: "Карты", actor: "Иван" });
	const loans = item(4, { resourceId: "bank/loans", catalogTitle: "Кредиты", actor: "Мария" });
	const olderCards = item(3, { resourceId: "bank/cards", catalogTitle: "Карты", actor: "Мария" });
	const broadcast = item(2, { type: "broadcast" });

	test("stacks by catalog in the order of the newest notification of each", () => {
		const stacks = groupIntoStacks([cards, loans, olderCards], "catalog");

		expect(stacks.map(({ title, items }) => [title, items.map(({ id }) => id)])).toEqual([
			["Карты", [5, 3]],
			["Кредиты", [4]],
		]);
	});

	test("stacks by author", () => {
		const stacks = groupIntoStacks([cards, loans, olderCards], "actor");

		expect(stacks.map(({ title, items }) => [title, items.map(({ id }) => id)])).toEqual([
			["Иван", [5]],
			["Мария", [4, 3]],
		]);
	});

	test("leaves a notification with no catalog or author on its own", () => {
		const stacks = groupIntoStacks([broadcast, item(1, { type: "broadcast" })], "actor");

		expect(stacks.map(({ items }) => items.map(({ id }) => id))).toEqual([[2], [1]]);
	});

	test("titles a catalog without a title by its resource", () => {
		const [stack] = groupIntoStacks([item(7, { resourceId: "bank/misc" })], "catalog");

		expect(stack.title).toBe("bank/misc");
	});
});

describe("opensPopup", () => {
	test("a comment does not open a popup, the other categories do", () => {
		expect(opensPopup(item(1, { type: "comment.new", category: "comments" }))).toBe(false);
		expect(opensPopup(item(2))).toBe(true);
		expect(opensPopup(item(3, { type: "review.assigned", category: "review" }))).toBe(true);
	});
});
