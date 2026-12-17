import { headingOf } from "@ext/enterprise/notifications/center/logic/notificationTexts";
import type { NotificationItem } from "@ext/enterprise/notifications/center/types";

const item = (overrides: Partial<NotificationItem> = {}): NotificationItem => ({
	id: 1,
	type: "article.changed",
	category: "content",
	title: "Handbook",
	objectsCount: 2,
	reason: "catalog_subscription",
	moreReasons: [],
	requirement: "read",
	unread: true,
	createdAt: "2026-11-26T10:00:00Z",
	...overrides,
});

describe("headingOf", () => {
	test("formats catalog changes without article count suffix", () => {
		expect(headingOf(item({ scope: "catalog", title: "Handbook", objectsCount: 3 }))).toBe(
			"Changes in the catalog “Handbook”",
		);
	});

	test("formats section changes without article count suffix", () => {
		expect(headingOf(item({ scope: "section", title: "Guides", objectsCount: 2 }))).toBe(
			"Changes in the section “Guides”",
		);
	});

	test("formats branch changes without article count suffix", () => {
		expect(headingOf(item({ type: "branch.changed", branch: "main", objectsCount: 4 }))).toBe(
			"Changes in the branch “main”",
		);
	});

	test("formats a single article change with its article title", () => {
		expect(headingOf(item({ title: "Intro", objectsCount: 1 }))).toBe("Changes in the article “Intro”");
	});
});
