import { expect, type Locator, type Page } from "@playwright/test";
import { GIT_CALL, GIT_SYNC, GIT_UI } from "@utils/budgets";
import { commitToRemote, type GitlabProject, getProject, nextTempRepoName } from "@utils/gitlab";
import { getTestRepoInfoFromEnv } from "@utils/source";
import { gitTest as test } from "@web/fixtures/git.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import { type ConflictVersion, conflictPanel, conflictVersion } from "@web/pom/conflict-panel.pom";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { hookCatalogPage } from "@web/utils/hookPages";
import { ARTICLE_CONTENT, prepareLinkedCatalog, remoteCatalogUrl } from "../catalog-setup";
import { readWorkdirFile, waitForIndexed, writeWorkdirFile } from "./stash-helpers";

/**
 * The article settings panel answered the way a hurried reader answers it: several clicks before the
 * first one is written, and values picked one by one before a version is taken for the whole panel.
 */

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const SETTINGS = "settings.md";
const FIELDS = ["Title", "Description"] as const;
type Side = Exclude<ConflictVersion, "both">;

const VALUES: Record<Side, { title: string; description: string; owner: string }> = {
	incoming: { description: "Theirs desc", owner: "Carol", title: "Settings Theirs" },
	mine: { description: "Mine desc", owner: "Bob", title: "Settings Mine" },
};

let catalogName: string;
let project: GitlabProject;

const path = (file: string) => `${catalogName}/${file}`;
const settings = ({ title, description, owner }: { title: string; description: string; owner: string }) =>
	`---\ntitle: ${title}\ndescription: ${description}\nproperties:\n  - id: owner\n    value:\n      - ${owner}\n---\n\nA body neither side touches.\n`;

type Manifest = { files: Record<string, { properties: { key: string; decided?: string }[] }> };

const decisions = async (page: Page) => {
	const manifest = JSON.parse(await readWorkdirFile(page, path(".git/gramax/conflicts.json"))) as Manifest;
	return manifest.files[SETTINGS]?.properties
		.filter((entry) => !entry.key.startsWith("properties."))
		.map((entry) => entry.decided);
};

const row = (panel: Locator, field: (typeof FIELDS)[number]) => panel.getByRole("listitem").filter({ hasText: field });
const chip = (panel: Locator, field: (typeof FIELDS)[number], side: Side) =>
	row(panel, field).getByTestId(`conflict-property-${side}`);

const openSettingsPanel = async (catalogPage: CatalogPage, page: Page) => {
	await catalogPage.goto(remoteCatalogUrl(catalogName, "settings"));
	await catalogPage.waitForLoad();
	await catalogPage.git().closePublish();
	await page.getByTestId("article-settings-conflict").click();
	await expect(conflictPanel(page)).toBeVisible({ timeout: GIT_UI });
	return conflictPanel(page);
};

/** Every place the answer shows: the manifest, the panel, the file and the title in the editor. */
const expectAllTaken = async (catalogPage: CatalogPage, page: Page, side: Side) => {
	const panel = conflictPanel(page);
	await expect.poll(() => decisions(page), { timeout: GIT_CALL }).toEqual([side, side]);
	await expect(conflictVersion(panel, side)).toHaveAttribute("aria-checked", "true", { timeout: GIT_CALL });
	for (const field of FIELDS) await expect(chip(panel, field, side)).toHaveAttribute("aria-pressed", "true");
	expect(await readWorkdirFile(page, path(SETTINGS))).toContain(`description: ${VALUES[side].description}`);
	const editor = new ArticleEditorPom(catalogPage);
	await expect(editor.body.getByText(VALUES[side].title, { exact: true })).toBeVisible({ timeout: GIT_CALL });
};

test.describe("the article settings panel", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		catalogName = nextTempRepoName(testInfo.workerIndex);
		await prepareLinkedCatalog(catalogPage, sharedPage, {
			files: {
				[catalogName]: {
					".doc-root.yaml": `title: ${catalogName}\nsyntax: xml\nproperties:\n  - id: owner\n    name: Owner\n    type: Enum\n    values:\n      - Alice\n      - Bob\n      - Carol\n`,
					[SETTINGS]: settings({ description: "Base desc", owner: "Alice", title: "Settings Base" }),
					"test.md": ARTICLE_CONTENT,
				},
			},
			name: catalogName,
		});
		project = await getProject(`${getTestRepoInfoFromEnv().tempGroup}/${catalogName}`);

		await writeWorkdirFile(sharedPage, path(SETTINGS), settings(VALUES.mine));
		await waitForIndexed(sharedPage, path(SETTINGS));
		await commitToRemote(
			project.id,
			[{ action: "update", content: settings(VALUES.incoming), filePath: SETTINGS }],
			"e2e: the repository answers every setting otherwise",
		);
		await catalogPage.git().sync();
		await expect(catalogPage.git().syncConflictAlert).toBeVisible({ timeout: GIT_SYNC });
		await catalogPage.git().syncConflictAlert.getByRole("button", { name: "Resolve conflict" }).click();
		await expect(catalogPage.git().syncConflictAlert).toBeHidden({ timeout: GIT_UI });
	});

	test("quick answers end on the last one in every field", async ({ catalogPage, sharedPage }) => {
		const panel = await openSettingsPanel(catalogPage, sharedPage);

		// No waiting between the clicks: each one lands while the answers before it are still being written.
		for (const side of ["mine", "incoming", "mine", "incoming"] as const)
			await conflictVersion(panel, side).click();
		await expectAllTaken(catalogPage, sharedPage, "incoming");

		await chip(panel, "Description", "incoming").click();
		await conflictVersion(panel, "incoming").click();
		await chip(panel, "Title", "mine").click();
		await conflictVersion(panel, "mine").click();
		await expectAllTaken(catalogPage, sharedPage, "mine");
	});

	test("a version taken in the header shows on a row whose value was picked before", async ({
		catalogPage,
		sharedPage,
	}) => {
		const panel = await openSettingsPanel(catalogPage, sharedPage);

		await chip(panel, "Title", "incoming").click();
		await expect(chip(panel, "Title", "incoming")).toHaveAttribute("aria-pressed", "true", { timeout: GIT_CALL });
		await conflictVersion(panel, "mine").click();
		await expectAllTaken(catalogPage, sharedPage, "mine");

		// The row marks the value it shows with a ring; the preview it held for the picked chip must be gone.
		await sharedPage.mouse.move(0, 0);
		await expect(chip(panel, "Title", "mine")).toHaveClass(/ring-1/);
		await expect(chip(panel, "Title", "incoming")).not.toHaveClass(/ring-1/);

		await conflictVersion(panel, "incoming").hover();
		for (const field of FIELDS) await expect(chip(panel, field, "incoming")).toHaveClass(/ring-1/);
		await sharedPage.mouse.move(0, 0);
		for (const field of FIELDS) await expect(chip(panel, field, "mine")).toHaveClass(/ring-1/);
	});
});
