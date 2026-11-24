import { expect, test } from "@playwright/test";
import { articleActionsButton, navItem } from "@utils/catalogTree";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import { notificationsTest } from "@web/tests/features/notifications/notifications.fixture";

const START_URL = "/-/-/-/-/notifications-test/test-article";

catalogTest.use({
	startUrl: START_URL,
	files: {
		"notifications-test": {
			"doc-root.yml": "title: Notifications Test\nsyntax: xml\n",
			"test-article.md": "---\ntitle: Test Article\n---\n\nSome content here.",
		},
	},
});

test.describe("Notification Settings", () => {
	catalogTest("button is hidden without enterprise", async ({ sharedPage, catalogPage }) => {
		await catalogPage.waitForLoad();
		const articleItem = navItem(sharedPage, "Test Article");
		await articleItem.hover();
		await articleActionsButton(sharedPage, "Test Article").click();
		const dropdownContent = sharedPage.getByTestId("dropdown-content");
		await expect(dropdownContent).toBeVisible();
		await expect(dropdownContent.getByRole("menuitem", { name: "Edit notifications" })).toBeHidden();
	});

	notificationsTest("button appears when enterprise is configured", async ({ editMenu }) => {
		await expect(editMenu.getByRole("menuitem", { name: "Edit notifications" })).toBeVisible();
	});

	notificationsTest("modal has correct default state", async ({ notificationDialog }) => {
		await expect(notificationDialog.getByRole("radio", { name: "Notify on creation", exact: true })).toBeChecked();
		await expect(notificationDialog.getByRole("radio", { name: "Do not notify" })).toBeVisible();
		await expect(notificationDialog.getByText("Groups", { exact: true }).first()).toBeVisible();
		await expect(notificationDialog.getByText("Users", { exact: true }).first()).toBeVisible();
		await expect(notificationDialog.getByRole("button", { name: "Save" })).toBeVisible();
	});

	notificationsTest("saves state to article file", async ({ notificationDialog, getArticleNotifications }) => {
		await notificationDialog.getByRole("radio", { name: "Notify on change", exact: true }).click();
		await notificationDialog.getByRole("button", { name: "Save" }).click();
		await expect(notificationDialog).toBeHidden();

		const notifications = await getArticleNotifications();
		expect(notifications).toMatchObject({ state: "on-change", groups: [], users: [] });
	});

	notificationsTest(
		"saves selected groups and users",
		async ({ enterprisePage, openNotificationDialog, getArticleNotifications }) => {
			await enterprisePage.route("**/sso/connectors/enabled", (route) => route.fulfill({ status: 200 }));
			const notificationDialog = await openNotificationDialog();
			await notificationDialog.getByRole("radio", { name: "Notify on creation or change" }).click();
			await notificationDialog.getByRole("combobox").filter({ hasText: "Select groups..." }).click();
			await enterprisePage.getByRole("option", { name: "Editors", exact: true }).click();
			await enterprisePage.keyboard.press("Escape");
			await notificationDialog.getByRole("combobox").filter({ hasText: "Search users..." }).click();
			await enterprisePage.getByPlaceholder("Find", { exact: true }).fill("alice");
			await enterprisePage.getByRole("option", { name: "alice@test.com (Alice Smith)", exact: true }).click();
			await enterprisePage.keyboard.press("Escape");

			await notificationDialog.getByRole("button", { name: "Save" }).click();
			await expect(notificationDialog).toBeHidden();

			const notifications = await getArticleNotifications();
			expect(notifications).toMatchObject({
				state: "on-both",
				groups: ["group-editors"],
				users: ["alice@test.com"],
			});
			await enterprisePage.unroute("**/sso/connectors/enabled");
		},
	);

	notificationsTest(
		"saves a manually entered user without an SSO connector",
		async ({ enterprisePage, openNotificationDialog, getArticleNotifications }) => {
			await enterprisePage.route("**/sso/connectors/enabled", (route) => route.fulfill({ status: 404 }));
			const notificationDialog = await openNotificationDialog();
			const emailInput = notificationDialog.getByRole("textbox", { name: "Enter an email and press Enter" });
			await emailInput.fill("alice@test.com");
			await emailInput.press("Enter");
			await expect(notificationDialog.getByText("alice@test.com", { exact: true })).toBeVisible();
			await notificationDialog.getByRole("button", { name: "Save" }).click();
			await expect(notificationDialog).toBeHidden();

			const notifications = await getArticleNotifications();
			expect(notifications).toMatchObject({
				state: "on-create",
				groups: [],
				users: ["alice@test.com"],
			});
			await enterprisePage.unroute("**/sso/connectors/enabled");
		},
	);

	notificationsTest(
		"loads previously saved settings",
		async ({ setArticleNotifications, openNotificationDialog }) => {
			await setArticleNotifications({ state: "on-change", groups: ["group-reviewers"], users: ["bob@test.com"] });

			const dialog = await openNotificationDialog();

			await expect(dialog.getByRole("radio", { name: "Notify on change", exact: true })).toBeChecked();
			await expect(dialog.getByText("Reviewers")).toBeVisible();
			await expect(dialog.getByText("bob@test.com")).toBeVisible();
		},
	);
});
