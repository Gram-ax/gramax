import { expect, type Locator, type Page, type Route } from "@playwright/test";
import { Dropdown } from "@shared-pom/atoms/dropdown";
import { GIT_CALL } from "@utils/budgets";
import { catalogNav, navItem } from "@utils/catalogTree";
import CatalogPage from "@web/pom/catalog.page";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { type EnterpriseTestFixture, enterpriseTest as test } from "../../fixtures/enterprise.fixture";
import type { EnterpriseRole } from "../../pom/enterprise.pom";
import {
	addGroups,
	changeResourceAccess,
	changeResourceMainBranch,
	snapshotGroupsConfig,
	snapshotResourceConfig,
	withStandConfigLock,
} from "../../utils/standConfig";
import { forgetBroadcasts } from "../../utils/standDatabase";
import { discardAll } from "../../utils/toolsApp";
import { loadedCard, openHome } from "../catalog-delete/catalogCards";

/** The stand's catalog that reader@test.com reads; the workspace owner owns every catalog of the space. */
const CATALOG = "reader";
const RESOURCE_ID = "gramax-test/reader";
const ARTICLE = "reader";

const GROUP = { id: "e2e-broadcast", name: "E2E Broadcast" };
const MIXED = { id: "e2e-broadcast-mixed", name: "E2E Broadcast mixed" };
const CROWD = { id: "e2e-broadcast-crowd", name: "E2E Broadcast crowd" };
const CROWD_SIZE = 501;
const READER = "reader@test.com";
/** A reader of the catalog who never signs in: the second recipient with access. */
const COLLEAGUE = "e2e-colleague@test.com";

const FEATURES = "notifications";

/** How often the notification center asks GES for news (`POLL_INTERVAL`). */
const POLL_INTERVAL = 60_000;

const PREVIEW = "**/enterprise/notifications/v2/broadcasts/preview";

test.use({ role: "workspaceOwner", experimentalFeatures: [FEATURES] });

// Every catalog the role has is cloned on its first sign-in, the reader signs in a fresh browser and waits for a poll.
test.setTimeout(8 * 60_000);

const openCatalog = async (page: Page) => {
	await openHome(page, CATALOG);
	await loadedCard(page, CATALOG).click();
	await expect(navItem(page, ARTICLE)).toBeVisible({ timeout: GIT_CALL });
};

/** The menu of the first article of the tree; its row reveals the trigger on hover. */
const openArticleActions = async (page: Page): Promise<Locator> => {
	const row = catalogNav(page).getByRole("listitem").first();
	await new Dropdown(page, row.getByRole("button", { name: "Article actions" }), undefined, undefined, row).open();
	return page.getByTestId("dropdown-content");
};

const openNotificationSettings = async (page: Page): Promise<Locator> => {
	const menu = await openArticleActions(page);
	await expect(menu.getByRole("menuitem", { name: "Notify", exact: true })).toHaveCount(0);
	await menu.getByRole("menuitem", { name: "Configure", exact: true }).click();
	const settings = page.getByRole("dialog", { name: "Article settings", exact: true });
	await settings.getByRole("button", { name: "Subscription", exact: true }).click();
	return settings;
};

const openBroadcastSettings = async (page: Page): Promise<Locator> => {
	const center = await openCenter(page);
	await center.getByRole("button", { name: "Create notification", exact: true }).click();
	const dialog = page.getByRole("dialog", { name: "Create notification", exact: true });
	await dialog.getByRole("combobox", { name: "Catalog" }).click();
	await page.getByRole("option", { name: CATALOG, exact: true }).click();
	await dialog.getByRole("combobox").filter({ hasText: "Select an article or section" }).click();
	await page.getByRole("option", { name: ARTICLE, exact: true }).click();
	return dialog;
};

const findGroup = async (page: Page, dialog: Locator, name: string) => {
	await dialog.getByRole("group", { name: "User groups", exact: true }).getByRole("combobox").click();
	// The opened list puts the cursor in its search field; the options come from GES as the query is typed.
	await page.keyboard.type(name.slice(0, 8));
	return page.getByRole("option").filter({ has: page.getByText(name, { exact: true }) });
};

const addGroup = async (page: Page, dialog: Locator, name: string) => {
	const option = await findGroup(page, dialog, name);
	await expect(option).toBeVisible();
	await option.click();
	await page.keyboard.press("Escape");
};

const recipients = (dialog: Locator) => dialog.getByTestId("broadcast-recipients");

/**
 * A browser of its own with the notification center turned on, signed in. The flag goes in before the sign-in: a
 * reload while the sign-in clones the role's catalogs leaves a broken repository. Without the socket the page hears
 * of what comes in from the poll alone; it returns once the first poll has taken what is already there.
 */
const signedInWithCenter = async (
	newSession: EnterpriseTestFixture["newSession"],
	role: EnterpriseRole,
	{ socket = true } = {},
) => {
	const session = await newSession(role);
	// Not connected to GES: the page holds an open socket nothing comes through.
	if (!socket) await session.page.routeWebSocket(/\/enterprise\/ws\/notifications/, () => {});
	await session.page.evaluate((features) => window.localStorage.setItem("enabled-features", features), FEATURES);
	await session.page.reload();
	const firstPoll = session.page.waitForResponse(/\/enterprise\/notifications\/v2\/summary/, { timeout: GIT_CALL });
	await session.signIn();
	await firstPoll;
	return session.page;
};

const openCenter = async (page: Page): Promise<Locator> => {
	await page.getByRole("button", { name: "Account" }).click();
	// The center starts once the signed-in app has its GES token.
	const item = page.getByRole("menuitem", { name: "Notifications" });
	await expect(item).toBeVisible();
	await item.click();
	const panel = page.getByTestId("notifications-panel");
	await expect(panel).toBeVisible();
	return panel;
};

const cardOf = (list: Locator, title: string) => list.getByRole("article", { name: title, exact: true });

/** The readers of the catalog, as its settings in the GES admin panel set them. */
const changeReaders = (change: (users: { value: string }[]) => { value: string }[]) =>
	changeResourceAccess(RESOURCE_ID, (access) => {
		access.reader.users = change(access.reader.users ?? []);
	});

test.describe("Broadcasts", () => {
	test.skip(true, "Manual broadcasts UI is temporarily hidden in NotificationsPanel");
	test("a broadcast sends an ordinary notification to group members with access", async ({
		sharedPage,
		baseURL,
		newSession,
	}) => {
		const title = `E2E broadcast ${Date.now()}`;

		// The groups and the roles of the stand are shared: one run at a time changes them.
		await withStandConfigLock(async () => {
			const restoreGroups = await snapshotGroupsConfig();
			const restoreAccess = await snapshotResourceConfig(RESOURCE_ID);
			try {
				await changeResourceMainBranch(RESOURCE_ID, "master");
				await test.step("the stand has two eligible groups and one mixed group", async () => {
					await addGroups({
						[GROUP.id]: {
							name: GROUP.name,
							members: [READER, COLLEAGUE],
						},
						[MIXED.id]: {
							name: MIXED.name,
							members: [READER, "editor@test.com"],
						},
						[CROWD.id]: {
							name: CROWD.name,
							members: Array.from({ length: CROWD_SIZE }, (_, i) => `crowd-${i}@test.com`),
						},
					});
					await changeResourceAccess(RESOURCE_ID, (access) => {
						access.reader.users = [...(access.reader.users ?? []), { value: COLLEAGUE }];
						access.reader.gxGroups = [...(access.reader.gxGroups ?? []), CROWD.id];
					});
					await forgetBroadcasts(RESOURCE_ID);
				});

				await openCatalog(sharedPage);
				await test.step("the catalog settings also expose notification preferences", async () => {
					const catalog = new CatalogPage(sharedPage, baseURL!);
					await catalog.openCatalogSettings("Subscription");
					const dialog = sharedPage.getByRole("dialog", { name: "Catalog Settings", exact: true });
					await expect(dialog.getByRole("switch", { name: "Receive notifications" })).toBeVisible();
					await expect(dialog.getByRole("button", { name: /^(Notify|Create notification)$/ })).toHaveCount(0);
					await dialog.getByRole("button", { name: "Close", exact: true }).click();
				});
				const articleSettings = await openNotificationSettings(sharedPage);
				await articleSettings.getByRole("button", { name: "Subscribers", exact: true }).click();
				await expect(articleSettings.getByRole("button", { name: "Notify", exact: true })).toHaveCount(0);
				await articleSettings.getByRole("button", { name: "Close", exact: true }).click();

				await test.step("the form says what is missing and sends nothing", async () => {
					const dialog = await openBroadcastSettings(sharedPage);

					await dialog.getByTestId("broadcast-send").click();

					await expect(dialog.getByText("Choose at least one addressee")).toBeVisible();
					await expect(dialog.getByText("Enter a title")).toBeVisible();
					await expect(dialog).toBeVisible();
					await dialog.getByRole("button", { name: "Cancel" }).click();
				});

				await test.step("more than 500 recipients ask the sender to confirm", async () => {
					const dialog = await openBroadcastSettings(sharedPage);
					await addGroup(sharedPage, dialog, CROWD.name);
					await expect(recipients(dialog)).toContainText(`${CROWD_SIZE} people will get it.`);
					await dialog.getByTestId("broadcast-title").fill(title);

					await dialog.getByTestId("broadcast-send").click();

					const confirm = sharedPage.getByRole("alertdialog");
					await expect(confirm).toContainText(`${CROWD_SIZE} people will get it. Send?`);
					await confirm.getByRole("button", { name: "Cancel" }).click();
					await expect(dialog).toBeVisible();
					await dialog.getByRole("button", { name: "Cancel" }).click();
				});

				await test.step("the confirmation counts the selection being sent, not the hint on screen", async () => {
					// The hint of the group is late, as a large SSO group makes it: GES has not answered it yet.
					const held: Route[] = [];
					await sharedPage.route(PREVIEW, async (route) => {
						const { groups } = route.request().postDataJSON() as { groups: string[] };
						if (groups.length && !held.length) held.push(route);
						else await route.continue();
					});
					try {
						const dialog = await openBroadcastSettings(sharedPage);
						await addGroup(sharedPage, dialog, CROWD.name);
						await expect.poll(() => held.length).toBe(1);
						await dialog.getByTestId("broadcast-title").fill(title);
						await expect(dialog.getByText(`${CROWD_SIZE} people will get it.`)).toHaveCount(0);

						await dialog.getByTestId("broadcast-send").click();

						const confirm = sharedPage.getByRole("alertdialog");
						await expect(confirm).toContainText(`${CROWD_SIZE} people will get it. Send?`);
						await confirm.getByRole("button", { name: "Cancel" }).click();
						await dialog.getByRole("button", { name: "Cancel" }).click();
					} finally {
						await held[0]?.continue();
						await sharedPage.unroute(PREVIEW);
					}
				});

				// Signed in before the send: what is unread when the page opens is not news and pops nothing up.
				const reader = await signedInWithCenter(newSession, "reader", { socket: false });

				await test.step("a group with a member without access cannot be selected", async () => {
					const dialog = await openBroadcastSettings(sharedPage);
					const option = await findGroup(sharedPage, dialog, MIXED.name);
					await expect(option).toBeDisabled();
					await expect(option).toContainText("No access to the catalog");
					await sharedPage.keyboard.press("Escape");
					await dialog.getByRole("button", { name: "Cancel" }).click();
				});

				await test.step("losing access after selection blocks the entire send", async () => {
					const dialog = await openBroadcastSettings(sharedPage);
					await addGroup(sharedPage, dialog, GROUP.name);
					await expect(recipients(dialog)).toContainText("2 people will get it.");
					await dialog.getByTestId("broadcast-title").fill(title);
					await changeReaders((users) => users.filter(({ value }) => value !== COLLEAGUE));

					await dialog.getByTestId("broadcast-send").click();

					const warning = sharedPage.getByRole("alertdialog");
					await expect(warning).toContainText(GROUP.name);
					await expect(warning).toContainText("Grant access or remove them");
					await warning.getByRole("button", { name: "Go back" }).click();
					await expect(recipients(dialog)).toContainText("0 people will get it.");
					await dialog.getByRole("button", { name: "Cancel" }).click();
					await changeReaders((users) => [...users, { value: COLLEAGUE }]);
				});

				await test.step("the eligible group receives the broadcast", async () => {
					const dialog = await openBroadcastSettings(sharedPage);
					await addGroup(sharedPage, dialog, GROUP.name);
					await expect(recipients(dialog)).toContainText("2 people will get it.");

					await dialog.getByTestId("broadcast-title").fill(title);
					await dialog.getByTestId("broadcast-text").fill("Read the article before Friday");
					await dialog.getByTestId("broadcast-send").click();
					await expect(dialog).toBeHidden();
					await expect(sharedPage.getByText("Notification sent", { exact: true })).toBeVisible();
				});

				await test.step("without the socket the poll pops the request up", async () => {
					const popup = reader.getByTestId("notification-popup");
					await expect(popup).toContainText(title, { timeout: POLL_INTERVAL + GIT_CALL });

					// Its only button closes it; a click elsewhere opens the article and reads the request.
					await popup.getByRole("button").click();

					await expect(popup).toBeHidden();
				});

				await test.step("the broadcast appears in the feed and supports ordinary read actions", async () => {
					const panel = await openCenter(reader);
					const card = cardOf(panel, title);
					await expect(card.getByTestId("notification-unread")).toBeVisible();
					await expect(panel.getByTestId("notifications-action-required")).toHaveCount(0);

					const marked = reader.waitForResponse("**/enterprise/notifications/v2/mark-all-read");
					await panel.getByRole("button", { name: "Read all" }).click();
					expect((await marked).ok()).toBe(true);
					await expect(card).toBeVisible();
					await expect(card.getByTestId("notification-unread")).toBeHidden();
				});
			} finally {
				await test.step("put the stand back", async () => {
					// Each file on its own: a GES that does not answer the reload must not keep the other one dirty.
					try {
						await restoreAccess();
					} finally {
						await restoreGroups();
					}
				});
			}
		});
	});

	test("the form warns about an article edited after the main branch", async ({ sharedPage, baseURL }) => {
		// The form opens only with the main branch set in the catalog config, which is the stand's.
		await withStandConfigLock(async () => {
			const restoreConfig = await snapshotResourceConfig(RESOURCE_ID);
			const editor = new ArticleEditorPom(new CatalogPage(sharedPage, baseURL!));
			try {
				await changeResourceMainBranch(RESOURCE_ID, "master");
				await openCatalog(sharedPage);
				await editor.focusAtEnd();
				await editor.type(" Not published yet.");
				await editor.forceSave();

				const dialog = await openBroadcastSettings(sharedPage);
				const users = dialog.getByRole("group", { name: "Individual recipients", exact: true });
				await users.getByRole("combobox").click();
				await sharedPage.keyboard.type(READER);
				await sharedPage.getByRole("option").filter({ hasText: READER }).click();
				await sharedPage.keyboard.press("Escape");
				await dialog.getByTestId("broadcast-title").fill("Review the published article");

				const warning = sharedPage.getByRole("alertdialog", { name: "Unpublished changes" });
				await expect(warning).toBeHidden();
				await dialog.getByTestId("broadcast-send").click();
				await expect(warning).toContainText(
					"Recipients will see the latest changes only after you publish them.",
				);
				await expect(warning.getByRole("button", { name: "Publish…" })).toBeVisible();
				await expect(warning.getByRole("button", { name: "Send", exact: true })).toBeVisible();
				await sharedPage.keyboard.press("Escape");
				await dialog.getByRole("button", { name: "Cancel" }).click();
			} finally {
				try {
					await discardAll(sharedPage, CATALOG);
				} finally {
					await restoreConfig();
				}
			}
		});
	});

	test("an editor can open personal notification settings but cannot send a broadcast", async ({ newSession }) => {
		const editor = await signedInWithCenter(newSession, "editor");
		await openHome(editor, "editor");
		await loadedCard(editor, "editor").click();

		const resource = "gramax-test/editor";
		await withStandConfigLock(async () => {
			const restore = await snapshotResourceConfig(resource);
			try {
				await changeResourceMainBranch(resource, "master");
				const settings = await openNotificationSettings(editor);
				const personal = settings.getByRole("switch", { name: "Receive notifications", exact: true });
				await expect(personal).toBeVisible();
				await expect(personal).toBeEnabled();
				await expect(settings.getByRole("button", { name: "Subscribers", exact: true })).toHaveCount(0);
				await expect(settings.getByRole("button", { name: "Notify", exact: true })).toHaveCount(0);
				await settings.getByRole("button", { name: "Close", exact: true }).click();
				const center = await openCenter(editor);
				await expect(center.getByRole("button", { name: "Create notification", exact: true })).toHaveCount(0);
			} finally {
				await restore();
			}
		});
	});
});
