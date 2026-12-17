import { expect } from "@playwright/test";
import { GIT_CALL, GIT_PUBLISH } from "@utils/budgets";
import { getGroup, getProject, nextTempRepoName } from "@utils/gitlab";
import { env } from "@utils/utils";
import CatalogPage from "@web/pom/catalog.page";
import { dump, load } from "js-yaml";
import { enterpriseTest } from "../fixtures/enterprise.fixture";
import {
	chooseGroup,
	closePublishDialog,
	createLocalCatalog,
	dismissSharedMaterialsError,
	openPublishDialog,
	typeInto,
} from "../pom/publishDialog.pom";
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
 * types one. A name already saved in the catalog settings takes precedence over the title.
 */
const WORKSPACE_CONFIG = "workspace.yaml";
/** `gramax-test`, the group the stand's workspace already takes its repositories from. */
const DEFAULT_GROUP_ID = 1560;
/** A repository of the stand's group that every run finds there. */
const TAKEN_REPOSITORY_NAME = "reader";
const NAME_TAKEN = "A repository with this name already exists";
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

test.use({ role: "workspaceOwner" });

test.describe("Publishing a local catalog on GES", () => {
	// The button asks GES, and GES asks GitLab, before it opens anything.
	test.describe.configure({ timeout: 3 * GIT_CALL });

	test.beforeEach(async ({ sharedPage: page }) => {
		await dismissSharedMaterialsError(page);
	});

	// The page is shared by the tests of a worker: an open dialog would cover the next test's page.
	test.afterEach(async ({ sharedPage: page }) => {
		await closePublishDialog(page);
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

	test("checks a repository name typed after choosing the group", async ({ sharedPage: page, defaultGroup }) => {
		await defaultGroup(null);
		const dialog = await openPublishDialog(page);
		const repositoryName = dialog.getByLabel("Repository name");
		const publish = dialog.getByRole("button", { name: "Publish", exact: true });
		await chooseGroup(dialog, page);

		await typeInto(repositoryName, `e2e-publish-${Date.now().toString(36)}`);
		await expect(publish).toBeEnabled({ timeout: GIT_CALL });

		await typeInto(repositoryName, TAKEN_REPOSITORY_NAME);
		await expect(dialog.getByText(NAME_TAKEN)).toBeVisible({ timeout: GIT_CALL });
		await expect(publish).toBeDisabled();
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

	test("publishes under the repository name saved in the catalog settings", async ({
		sharedPage: page,
		defaultGroup,
	}, testInfo) => {
		const group = await getGroup(env("GX_E2E_GIT_TEMP_GROUP"));
		const repositoryName = nextTempRepoName(testInfo.workerIndex);
		const title = `${repositoryName} title`;
		const projectPath = `${group.full_path}/${repositoryName}`;
		await defaultGroup(group.id);

		// Both names use the run prefix so GitLab teardown also cleans up a wrongly named repository.
		const restoreConfigured = await snapshotConfigFile(`repositories/${projectPath}.yaml`);
		const restoreGenerated = await snapshotConfigFile(`repositories/${projectPath}-title.yaml`);
		try {
			await createLocalCatalog(page, title);
			const catalog = new CatalogPage(page, "/");
			await catalog.openCatalogSettings("Repository");
			await typeInto(catalog.modal.getByRole("textbox", { name: "Name", exact: true }), repositoryName);
			await catalog.saveSettings();
			await expect(page).toHaveURL(
				(url) => url.pathname.startsWith("/-/-/-/-/") && url.pathname.split("/").includes(repositoryName),
			);

			await page.getByRole("button", { name: "Publish catalog", exact: true }).click();
			await page.waitForURL(
				(url) => url.pathname.includes(`/${encodeURIComponent(group.full_path)}/${repositoryName}/`),
				{ timeout: GIT_PUBLISH },
			);
			await expect(catalog.git().branchTrigger).toBeVisible();
			expect((await getProject(projectPath)).path_with_namespace).toBe(projectPath);
		} finally {
			await restoreConfigured();
			await restoreGenerated();
		}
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
