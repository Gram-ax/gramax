import { expect } from "@playwright/test";
import { GIT_CALL, GIT_SYNC, GIT_UI } from "@utils/budgets";
import { navItem } from "@utils/catalogTree";
import { env } from "@utils/utils";
import CatalogPage from "@web/pom/catalog.page";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { GitPom } from "@web/pom/git.pom";
import { readWorkdirFile, waitForIndexed, writeWorkdirFile } from "@web/tests/features/git/stash/stash-helpers";
import { enterpriseTest as test } from "../../fixtures/enterprise.fixture";
import {
	createRemoteBranch,
	deleteRemoteBranch,
	reloadGesConfig,
	snapshotResourceConfig,
	withStandConfigLock,
	writeConfigFile,
} from "../../utils/standConfig";
import { loadedCard, openHome } from "../catalog-delete/catalogCards";

/**
 * The main branch of a catalog is protected once its resource config names it: nobody publishes into it, merges go
 * through a merge request. A branch made for the run stands in as that main branch, so the stand's own master is never
 * written to.
 */

const CATALOG = "editor";
const RESOURCE_ID = "gramax-test/editor";
const ARTICLE = "e2e-protected.md";

test.setTimeout(6 * 60_000);

const gitlab = (path: string, init?: RequestInit) =>
	fetch(`${env("GIT_SERVER_URL")}/api/v4/projects/${encodeURIComponent(RESOURCE_ID)}${path}`, {
		...init,
		headers: { "Content-Type": "application/json", "PRIVATE-TOKEN": env("GIT_SERVER_TOKEN") },
	});

const commitArticle = async (branch: string, action: "create" | "update", body: string) => {
	const res = await gitlab("/repository/commits", {
		body: JSON.stringify({
			actions: [{ action, content: `---\ntitle: Protected\n---\n\n${body}\n`, file_path: ARTICLE }],
			branch,
			commit_message: `e2e: ${action} ${ARTICLE}`,
		}),
		method: "POST",
	});
	if (!res.ok) throw new Error(`GitLab commit to ${branch}: ${res.status} ${await res.text()}`);
};

const protect = (mainBranch: string) =>
	writeConfigFile(
		`repositories/${RESOURCE_ID}.yaml`,
		`mainBranch: ${mainBranch}\naccess:\n  editor:\n    users:\n      - value: editor@test.com\n    gxGroups: []\n`,
	).then(reloadGesConfig);

test.describe("A protected main branch", () => {
	test("allows a clean instant merge into the protected main branch", async ({ newSession }, testInfo) => {
		const main = `e2e-main-${testInfo.parallelIndex}-${Date.now()}`;
		const work = `${main}-work`;

		await withStandConfigLock(async () => {
			const restoreConfig = await snapshotResourceConfig(RESOURCE_ID);
			try {
				await createRemoteBranch(RESOURCE_ID, main);
				await protect(main);

				const editor = await newSession("editor");
				await editor.signIn();
				const git = new GitPom(editor.page);
				await openHome(editor.page, CATALOG);
				await loadedCard(editor.page, CATALOG).click();
				await git.sync();
				await git.switchBranch(main);
				await git.createBranch(work);

				await git.mergeCurrentInto(main);

				await git.assertCurrentBranch(main, GIT_SYNC);
			} finally {
				await restoreConfig();
				await deleteRemoteBranch(RESOURCE_ID, work);
				await deleteRemoteBranch(RESOURCE_ID, main);
			}
		});
	});

	test("resolves conflicting instant merge in the source branch", async ({ newSession, baseURL }, testInfo) => {
		const main = `e2e-main-${testInfo.parallelIndex}-${Date.now()}`;
		const work = `${main}-work`;

		await withStandConfigLock(async () => {
			const restoreConfig = await snapshotResourceConfig(RESOURCE_ID);
			try {
				await createRemoteBranch(RESOURCE_ID, main);
				await commitArticle(main, "create", "The release ships in autumn.");
				await protect(main);

				const editor = await newSession("editor");
				await editor.signIn();
				const git = new GitPom(editor.page);
				await openHome(editor.page, CATALOG);
				await loadedCard(editor.page, CATALOG).click();
				await git.sync();
				await git.switchBranch(main);
				await git.createBranch(work);

				const path = `${CATALOG}/${ARTICLE}`;
				await expect.poll(() => readWorkdirFile(editor.page, path), { timeout: GIT_SYNC }).toContain("autumn");
				// Through the editor, not a write behind the app: see ArticleEditorPom.rewrite.
				await navItem(editor.page, "Protected").click();
				await new ArticleEditorPom(new CatalogPage(editor.page, baseURL!)).rewrite(
					"The release ships on Friday.",
				);
				await git.publish("e2e: work edit");
				await commitArticle(main, "update", "The release ships on Monday.");

				await git.mergeCurrentInto(main);

				await expect(editor.page.getByRole("dialog").filter({ hasText: "Merge branches" })).toBeHidden({
					timeout: GIT_SYNC,
				});
				await git.assertCurrentBranch(work);
				await git.openPublish();
				await expect(git.publishTab.getByTestId("catalog-conflicts")).toBeVisible({ timeout: GIT_CALL });
				await expect(git.publishTab.getByRole("button", { name: "Add new branch" })).toHaveCount(0);
			} finally {
				await restoreConfig();
				await deleteRemoteBranch(RESOURCE_ID, work);
				await deleteRemoteBranch(RESOURCE_ID, main);
			}
		});
	});

	test("shows its conflicts in the publish panel instead of a new branch", async ({ newSession }, testInfo) => {
		const main = `e2e-main-${testInfo.parallelIndex}-${Date.now()}`;

		await withStandConfigLock(async () => {
			const restoreConfig = await snapshotResourceConfig(RESOURCE_ID);
			try {
				await createRemoteBranch(RESOURCE_ID, main);
				await commitArticle(main, "create", "The release ships in autumn.");
				await protect(main);

				const editor = await newSession("editor");
				await editor.signIn();
				const git = new GitPom(editor.page);
				await openHome(editor.page, CATALOG);
				await loadedCard(editor.page, CATALOG).click();
				await git.sync();
				await git.switchBranch(main);

				const path = `${CATALOG}/${ARTICLE}`;
				await expect.poll(() => readWorkdirFile(editor.page, path), { timeout: GIT_SYNC }).toContain("autumn");
				await writeWorkdirFile(
					editor.page,
					path,
					"---\ntitle: Protected\n---\n\nThe release ships on Friday.\n",
				);
				await waitForIndexed(editor.page, path);
				await commitArticle(main, "update", "The release ships on Monday.");

				await git.sync();
				await expect(git.syncConflictAlert).toBeVisible({ timeout: GIT_SYNC });
				await git.syncConflictAlert.getByRole("button", { name: "Resolve conflict" }).click();
				await expect(git.syncConflictAlert).toBeHidden({ timeout: GIT_UI });

				await git.openPublish();
				await expect(git.publishTab.getByTestId("catalog-conflicts")).toBeVisible({ timeout: GIT_CALL });
				await expect(git.publishTab.getByRole("button", { name: "Add new branch" })).toHaveCount(0);
			} finally {
				await restoreConfig();
				await deleteRemoteBranch(RESOURCE_ID, main);
			}
		});
	});
});
