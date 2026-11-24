import { getNotificationArticlePathname } from "@ext/enterprise/notifications/getNotificationArticlePathname";

describe("getNotificationArticlePathname", () => {
	test("turns the short editor path of a managed storage into the portal path", () => {
		expect(getNotificationArticlePathname("/demo_rshb/docs/master/-/folder/article")).toBe("/docs/folder/article");
	});

	test("turns the full editor path into the portal path", () => {
		expect(getNotificationArticlePathname("/gitlab.example.com/demo_rshb/docs/master/-/folder/article")).toBe(
			"/docs/folder/article",
		);
	});

	test("takes the repository name, not the local catalog directory", () => {
		expect(
			getNotificationArticlePathname("/gitlab.example.com/demo_rshb/docs/master/local-docs/folder/article"),
		).toBe("/docs/folder/article");
	});

	test("keeps a portal path as is", () => {
		expect(getNotificationArticlePathname("/docs/folder/article")).toBe("/docs/folder/article");
	});
});
