import { expect, type Locator, type Page } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { gotoWhenReady } from "@utils/navigation";
import CatalogPage from "@web/pom/catalog.page";
import { HomePage } from "@web/pom/home.page";
import { dump, load } from "js-yaml";
import { enterpriseTest } from "../fixtures/enterprise.fixture";
import {
	readConfigFile,
	reloadGesConfig,
	snapshotConfigFile,
	withStandConfigLock,
	writeConfigFile,
} from "../utils/standConfig";

/**
 * Publishing a local catalog on a GES with a default GitLab group for new catalogs works like GES Cloud: the repository
 * name comes from the title, and a dialog asks for both only when the title is missing or the name is taken. Without
 * the group the dialog always opens and asks for the group too; its repository name follows the title until the user
 * types one. No case publishes: each one stops at what the button opens or at a refused name.
 */
const WORKSPACE_CONFIG = "workspace.yaml";
/** `gramax-test`, the group the stand's workspace already takes its repositories from. */
const DEFAULT_GROUP_ID = 1560;
/** A repository of the stand's group that every run finds there. */
const TAKEN_REPOSITORY_NAME = "reader";
const GROUP_PATH = "gramax-test";
const NAME_TAKEN = /already tied to another catalog/;
const NEW_CATALOG_PATH = /^\/-\/-\/-\/-\/(?<name>untitled[\w-]*)/;
const TITLE = "Моя База";
const TITLE_REPOSITORY_NAME = "moya-baza";

type WorkspaceConfig = { git?: { defaultGroupId?: number } };

const setDefaultGroup = async (groupId: number | null) => {
	const config = load(await readConfigFile(WORKSPACE_CONFIG)) as WorkspaceConfig;
	if (groupId === null) delete config.git.defaultGroupId;
	else config.git.defaultGroupId = groupId;
	await writeConfigFile(WORKSPACE_CONFIG, dump(config));
	await reloadGesConfig();
};

const test = enterpriseTest.extend<{ defaultGroup: (groupId: number | null) => Promise<void> }>({
	defaultGroup: [
		// biome-ignore lint/correctness/noEmptyPattern: Playwright requires the destructuring form
		async ({}, use) => {
			await withStandConfigLock(async () => {
				const restore = await snapshotConfigFile(WORKSPACE_CONFIG);
				try {
					await use(setDefaultGroup);
				} finally {
					await restore();
				}
			});
		},
		// Another scenario may hold the lock for its whole six-minute budget.
		{ timeout: 6 * 60_000 },
	],
});

/** The stand's shared materials sync can fail at any moment of the run; its dialog makes everything below it inert. */
const sharedMaterialsError = (page: Page) =>
	page.getByRole("alertdialog", { name: "Failed to load shared materials", exact: true });

/**
 * That dialog, opening while a field is filled, sends the keys to the field focused before it: type again until the
 * field holds the value, and leave no field focused for the next one to spill into.
 */
const typeInto = async (field: Locator, value: string) => {
	await expect(async () => {
		await field.fill(value, { timeout: 5000 });
		await expect(field).toHaveValue(value, { timeout: 1000 });
	}).toPass({ timeout: GIT_CALL });
	await field.blur();
};

const setCatalogTitle = async (page: Page, title: string) => {
	const catalogPage = new CatalogPage(page, "/");
	await catalogPage.openCatalogSettings();
	await typeInto(catalogPage.modal.getByRole("textbox", { name: "Catalog Title" }), title);
	await catalogPage.saveSettings();
};

const createLocalCatalog = async (page: Page, title?: string) => {
	await gotoWhenReady(page, "/");
	// The home page of a loaded stand takes longer than one assertion budget to show the menu.
	let addCatalog: Awaited<ReturnType<HomePage["topBar"]["getAddCatalog"]>>;
	await expect(async () => {
		addCatalog = await new HomePage(page, "/").topBar.getAddCatalog();
	}).toPass({ timeout: GIT_CALL });
	await addCatalog.open();
	await (await addCatalog.findItemByTitle("Create new catalog")).click();
	await page.waitForURL((url) => NEW_CATALOG_PATH.test(url.pathname));
	if (title) await setCatalogTitle(page, title);
};

const publishDialog = (page: Page) => page.getByRole("dialog", { name: "Publish catalog", exact: true });

const openPublishDialog = async (page: Page, title?: string) => {
	await createLocalCatalog(page, title);
	await page.getByTestId("connect-storage-trigger").click();
	const dialog = publishDialog(page);
	await expect(dialog).toBeVisible({ timeout: GIT_CALL });
	return dialog;
};

const chooseGroup = async (dialog: Locator, page: Page, group: string | null = GROUP_PATH) => {
	const trigger = dialog.getByRole("combobox", { name: "Group", exact: true });
	const search = page.getByPlaceholder("Find", { exact: true });
	const option = group
		? page.getByRole("option", { name: group, exact: true })
		: page.getByRole("option").filter({ hasNotText: GROUP_PATH }).first();

	// The picker only renders one batch of options until the user scrolls or searches.
	await expect(async () => {
		if ((await trigger.getAttribute("aria-expanded", { timeout: 5000 })) !== "true")
			await trigger.click({ timeout: 5000 });
		await search.fill(group ?? "", { timeout: 5000 });
		await option.click({ timeout: 5000 });
	}).toPass({ timeout: GIT_CALL });
};

test.use({ role: "workspaceOwner" });

test.describe("Publishing a local catalog on GES", () => {
	// The button asks GES, and GES asks GitLab, before it opens anything.
	test.describe.configure({ timeout: 3 * GIT_CALL });

	test.beforeEach(async ({ sharedPage: page }) => {
		// The dialog may close on its own before the click; Playwright still waits for it to be gone.
		await page.addLocatorHandler(sharedMaterialsError(page), (error) =>
			error
				.getByRole("button", { name: "Close", exact: true })
				.click({ timeout: 2000 })
				.catch(() => {}),
		);
	});

	// The page is shared by the tests of a worker: an open dialog would cover the next test's page.
	test.afterEach(async ({ sharedPage: page }) => {
		const dialog = publishDialog(page);
		try {
			await expect(async () => {
				if (await dialog.isVisible()) await page.keyboard.press("Escape");
				await expect(dialog).toBeHidden({ timeout: 2000 });
			}).toPass({ timeout: GIT_CALL });
		} finally {
			await page.removeLocatorHandler(sharedMaterialsError(page));
		}
	});

	test("a workspace without a default group asks for the group in the publish dialog", async ({
		sharedPage: page,
		defaultGroup,
	}) => {
		await defaultGroup(null);

		const dialog = await openPublishDialog(page);

		await expect(dialog.getByText("Group", { exact: true })).toBeVisible();
		await expect(dialog.getByText("Connect storage")).toBeHidden();
		await expect(dialog.getByRole("button", { name: "Publish" })).toBeDisabled();
	});

	test("a group where the name is taken refuses it as soon as the group is chosen", async ({
		sharedPage: page,
		defaultGroup,
	}) => {
		await defaultGroup(null);
		const dialog = await openPublishDialog(page);
		await dialog.getByLabel("Repository name").fill(TAKEN_REPOSITORY_NAME);

		await chooseGroup(dialog, page);

		await expect(dialog.getByText(NAME_TAKEN)).toBeVisible({ timeout: GIT_CALL });
	});

	test("a name typed after the group is checked only on publish", async ({ sharedPage: page, defaultGroup }) => {
		await defaultGroup(null);
		const dialog = await openPublishDialog(page);
		await chooseGroup(dialog, page);
		await expect(dialog.getByRole("button", { name: "Publish" })).toBeEnabled({ timeout: GIT_CALL });

		await dialog.getByLabel("Repository name").fill(TAKEN_REPOSITORY_NAME);
		await expect(dialog.getByText(NAME_TAKEN)).toBeHidden();
		await dialog.getByRole("button", { name: "Publish" }).click();

		await expect(dialog.getByText(NAME_TAKEN)).toBeVisible({ timeout: GIT_CALL });
	});

	test("a title set before publishing gives the group dialog its repository name", async ({
		sharedPage: page,
		defaultGroup,
	}) => {
		await defaultGroup(null);

		const dialog = await openPublishDialog(page, TITLE);

		await expect(dialog.getByLabel("Catalog Title")).toHaveValue(TITLE);
		await expect(dialog.getByLabel("Repository name")).toHaveValue(TITLE_REPOSITORY_NAME);
	});

	test("a repository name typed by hand stays through title edits and group choices", async ({
		sharedPage: page,
		defaultGroup,
	}) => {
		await defaultGroup(null);
		const dialog = await openPublishDialog(page);
		const title = dialog.getByLabel("Catalog Title");
		const repositoryName = dialog.getByLabel("Repository name");
		const publish = dialog.getByRole("button", { name: "Publish" });
		await typeInto(title, TITLE);
		await expect(repositoryName).toHaveValue(TITLE_REPOSITORY_NAME);

		await typeInto(repositoryName, "manual-code");
		await typeInto(title, "Другая База");
		await expect(repositoryName).toHaveValue("manual-code");

		await chooseGroup(dialog, page);
		await expect(publish).toBeEnabled({ timeout: GIT_CALL });
		await expect(repositoryName).toHaveValue("manual-code");

		await chooseGroup(dialog, page, null);
		await expect(publish).toBeEnabled({ timeout: GIT_CALL });
		await expect(repositoryName).toHaveValue("manual-code");
	});

	test("a catalog without a title opens the names dialog without the group", async ({
		sharedPage: page,
		defaultGroup,
	}) => {
		await defaultGroup(DEFAULT_GROUP_ID);

		const dialog = await openPublishDialog(page);

		await expect(dialog.getByLabel("Repository name")).toBeVisible();
		await expect(dialog.getByText("Group", { exact: true })).toBeHidden();
	});
});
