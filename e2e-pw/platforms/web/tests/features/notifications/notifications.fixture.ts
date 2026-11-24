import type { WorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import { expect, type Locator, type Page } from "@playwright/test";
import { Dropdown } from "@shared-pom/atoms/dropdown";
import { navItem } from "@utils/catalogTree";
import { catalogTest } from "@web/fixtures/catalog.fixture";

const MOCK_GROUPS = {
	"group-editors": { name: "Editors", members: [] },
	"group-reviewers": { name: "Reviewers", members: [] },
};

const MOCK_USERS = [
	{ name: "Alice Smith", email: "alice@test.com" },
	{ name: "Bob Jones", email: "bob@test.com" },
];

export interface ArticleNotifications {
	state?: string;
	groups?: string[];
	users?: string[];
}

export interface EnterpriseFixture {
	enterprisePage: Page;
	editMenu: Locator;
	notificationDialog: Locator;
	openNotificationDialog: () => Promise<Locator>;
	getArticleNotifications: () => Promise<ArticleNotifications | null>;
	setArticleNotifications: (notifications: ArticleNotifications) => Promise<void>;
	selectGroup: (name: string) => Promise<void>;
	selectUser: (email: string) => Promise<void>;
}

/**
 * Кнопка «…» у статьи живёт только под курсором: её проявляет наведение на сам пункт дерева, и
 * любая перерисовка reveal снимает. Прежний «навёл и кликнул» падал на `hover` по actionTimeout,
 * потому что пункт к этому моменту ещё не отрисован, а ждать его никто не просил.
 *
 * Берём общий `Dropdown` с `revealedBy`: он ждёт пункт, ретраит пару «проявить и кликнуть» и
 * выходит по открытому меню, а не по состоявшемуся клику.
 */
const openArticleActions = async (page: Page): Promise<Locator> => {
	const articleItem = page.locator('[data-qa="catalog-navigation-article-link-level-1"]').first();
	await expect(articleItem).toBeVisible();

	const dropdown = new Dropdown(page, articleItem.getByTestId("article-actions"), undefined, undefined, articleItem);
	await dropdown.open();

	return page.getByTestId("dropdown-content");
};

export const notificationsTest = catalogTest.extend<EnterpriseFixture>({
	enterprisePage: async ({ sharedPage, catalogPage }, use) => {
		const previousEnterpriseConfig = await sharedPage.evaluate(async () => {
			const app = await window.app!;
			const workspace = app.wm.current();
			const workspaceConfig = app.wm.getWorkspaceConfig(workspace.path())?.config;
			if (!workspaceConfig) throw new Error("Workspace config is not available");
			const currentConfig = workspaceConfig.inner();

			workspaceConfig.update({
				...currentConfig,
				enterprise: {
					...(currentConfig.enterprise ?? {}),
					gesUrl: "http://mock-ges.local",
				},
			});
			await workspaceConfig.save();

			return currentConfig.enterprise ?? null;
		});

		await sharedPage.evaluate(async () => {
			const app = await window.app!;
			await app.em.setGesUrl("http://mock-ges.local");
		});

		await sharedPage.evaluate(async () => {
			await window.debug.setSourceData({
				sourceType: "GitLab",
				userName: "test-user",
				userEmail: "test@test.com",
				domain: "mock-ges.local",
				token: "mock-token-123",
			} as Parameters<typeof window.debug.setSourceData>[0]);
		});

		await sharedPage.route("**/enterprise/config/groups/get**", async (route) => {
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify(MOCK_GROUPS),
			});
		});

		await sharedPage.route("**/sso/connectors/getUsers**", async (route) => {
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify(MOCK_USERS),
			});
		});

		await sharedPage.reload({ waitUntil: "domcontentloaded" });
		await catalogPage.waitForLoad();
		await expect(navItem(sharedPage, "Test Article")).toBeVisible();

		await use(sharedPage);

		await sharedPage.unroute("**/enterprise/config/groups/get**");
		await sharedPage.unroute("**/sso/connectors/getUsers**");
		await sharedPage.evaluate(
			async (previousEnterpriseConfig) => {
				const app = await window.app!;
				const workspace = app.wm.current();
				const workspaceConfig = app.wm.getWorkspaceConfig(workspace.path())?.config;
				if (!workspaceConfig) throw new Error("Workspace config is not available");
				const currentConfig = workspaceConfig.inner();

				workspaceConfig.update({
					...currentConfig,
					enterprise: previousEnterpriseConfig ?? {},
				});
				await workspaceConfig.save();

				await app.em.clearGesUrl();
			},
			previousEnterpriseConfig satisfies WorkspaceConfig["enterprise"] | null,
		);
	},

	editMenu: async ({ enterprisePage }, use) => {
		const dropdownContent = await openArticleActions(enterprisePage);

		await use(dropdownContent);
	},

	notificationDialog: async ({ editMenu, enterprisePage }, use) => {
		await editMenu.getByRole("menuitem", { name: "Edit notifications" }).click();
		const dialog = enterprisePage.getByRole("dialog");
		await expect(dialog).toBeVisible();

		await use(dialog);
	},

	openNotificationDialog: async ({ enterprisePage }, use) => {
		await use(async () => {
			const dropdownContent = await openArticleActions(enterprisePage);
			await dropdownContent.getByRole("menuitem", { name: "Edit notifications" }).click();
			const dialog = enterprisePage.getByRole("dialog");
			await expect(dialog).toBeVisible();
			return dialog;
		});
	},

	getArticleNotifications: async ({ enterprisePage }, use) => {
		await use(() =>
			enterprisePage.evaluate(async () => {
				const app = await window.app!;
				const { catalogName, itemLogicPath } = window.debug.RouterPathProvider.parsePath(
					window.location.pathname,
				);
				const catalog = await app.wm.current().getContextlessCatalog(catalogName!);
				const article = catalog.findArticle(itemLogicPath!.join("/"), []);
				return article.props.notifications ?? null;
			}),
		);
	},

	setArticleNotifications: async ({ enterprisePage }, use) => {
		await use((notifications: ArticleNotifications) =>
			enterprisePage.evaluate(async (n) => {
				const app = await window.app!;
				const { catalogName, itemLogicPath } = window.debug.RouterPathProvider.parsePath(
					window.location.pathname,
				);
				const catalog = await app.wm.current().getContextlessCatalog(catalogName!);
				const article = catalog.findArticle(itemLogicPath!.join("/"), []);
				article.props.notifications = n;
				await article.save();
			}, notifications),
		);
	},

	selectGroup: async ({ notificationDialog, enterprisePage }, use) => {
		await use(async (name: string) => {
			const groupsCombobox = notificationDialog.getByRole("combobox").first();
			await groupsCombobox.click();
			await enterprisePage.getByText(name).click();
			await enterprisePage.keyboard.press("Escape");
		});
	},

	selectUser: async ({ notificationDialog, enterprisePage }, use) => {
		await use(async (email: string) => {
			const usersCombobox = notificationDialog
				.getByRole("combobox", { name: /search users/i })
				.or(notificationDialog.getByRole("combobox").nth(1));
			await usersCombobox.click();
			const searchInput = enterprisePage.locator("[cmdk-input]");
			await expect(searchInput).toBeVisible();
			await searchInput.pressSequentially(email.split("@")[0]!, { delay: 100 });
			await expect(enterprisePage.getByText(email, { exact: false }).first()).toBeVisible();
			await enterprisePage.getByText(email, { exact: false }).first().click();
			await enterprisePage.keyboard.press("Escape");
		});
	},
});
