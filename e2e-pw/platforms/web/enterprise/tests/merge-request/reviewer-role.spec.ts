import { expect } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { gotoWhenReady } from "@utils/navigation";
import { GitPom } from "@web/pom/git.pom";
import { enterpriseTest as test } from "../../fixtures/enterprise.fixture";
import { deleteRemoteBranch, snapshotResourceConfig, withStandConfigLock } from "../../utils/standConfig";
import { loadedCard, openHome } from "../catalog-delete/catalogCards";

/** The stand's catalog where editor@test.com is an editor and reader@test.com has no role at all. */
const CATALOG = "editor";
const RESOURCE_ID = "gramax-test/editor";
const APPROVER = "reader@test.com";

// Cloning the catalog for a new session and pushing to the stand's GitLab both take their time.
test.setTimeout(6 * 60_000);

test.describe("Merge request reviewers", () => {
	test("an editor's merge request gives its approver the reviewer role", async ({ newSession }, testInfo) => {
		const branch = `e2e-reviewer-${testInfo.parallelIndex}-${Date.now()}`;
		let mergeRequestLink = "";

		// The stand's GES config and the approver are shared: one run at a time, so no other one takes the role away.
		await withStandConfigLock(async () => {
			const editor = await newSession("editor");
			await editor.signIn();
			const editorGit = new GitPom(editor.page);
			const restoreConfig = await snapshotResourceConfig(RESOURCE_ID);
			try {
				await test.step("the approver has no access to the catalog yet", async () => {
					const before = await newSession("reader");
					await before.signIn();
					await openHome(before.page, "reader");
					await expect(before.page.getByRole("heading", { name: CATALOG, exact: true })).toHaveCount(0);
				});

				await test.step("the editor opens a merge request from a new branch with the approver", async () => {
					await openHome(editor.page, CATALOG);
					await loadedCard(editor.page, CATALOG).click();
					await expect(editor.page).toHaveURL(new RegExp(`/${CATALOG}(/|$)`));
					await editorGit.createBranch(branch);
					await editorGit.createMergeRequest("master", [APPROVER]);
				});

				await test.step("publishing the merge request gives the approver the reviewer role", async () => {
					await editorGit.publish(`e2e: merge request for ${APPROVER}`);
					await expect(editor.page.getByText("Failed to add reviewers")).toHaveCount(0);
					await expect(editor.page.getByText("Insufficient permissions to add reviewers")).toHaveCount(0);
					// What the author shares with the approver: the address of the merge request branch.
					mergeRequestLink = new URL(editor.page.url()).pathname;
					expect(mergeRequestLink).toContain(`/${branch}/`);
				});

				await test.step("the approver opens the merge request", async () => {
					// A new sign-in: a session keeps the permissions it got until the next refresh.
					const after = await newSession("reader");
					const sharedMaterialsError = after.page.getByRole("alertdialog", {
						name: "Failed to load shared materials",
						exact: true,
					});
					await after.page.addLocatorHandler(sharedMaterialsError, async () => {
						await sharedMaterialsError.getByRole("button", { name: "Close", exact: true }).click();
					});
					await after.signIn();
					// The catalog now shows up for the approver, who was not given any role in it.
					await openHome(after.page, CATALOG);

					// The role covers the merge request branch only, so the approver comes in by its link.
					await gotoWhenReady(after.page, mergeRequestLink);
					const changeBranch = after.page.getByRole("alertdialog", { name: "Change branch?", exact: true });
					await expect(changeBranch).toBeVisible({ timeout: GIT_CALL });
					await changeBranch.getByRole("button", { name: "Change and synchronize" }).click();
					await expect(changeBranch).toBeHidden({ timeout: GIT_CALL });
					await expect(after.page).toHaveURL(new RegExp(`/${branch}/`));

					// Shown only to who may edit the catalog content: the reviewer role is what gives it to the approver.
					const mergeRequest = after.page.getByRole("button", { name: "Merge Request" });
					await expect(mergeRequest).toBeVisible({ timeout: GIT_CALL });
					await mergeRequest.click();
					// The approver finds themself among the merge request reviewers.
					const approverRow = after.page.getByText(APPROVER);
					await expect(approverRow).toBeVisible();
					await expect(approverRow).toContainText("(You)");
				});
			} finally {
				// However far the test got: the stand is shared by the whole run.
				await test.step("put the stand back", async () => {
					await restoreConfig();
					await deleteRemoteBranch(RESOURCE_ID, branch);
				});
			}
		});
	});
});
