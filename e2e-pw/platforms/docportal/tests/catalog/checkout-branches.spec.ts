import { baseTest as test } from "@docportal/fixtures/base.fixture";
import { expect } from "@playwright/test";
import { CATALOG_OPEN, GIT_CALL, REMOTE_LIST } from "@utils/budgets";
import { commitFiles, createProject, deleteProject, nextTempRepoName, type TempRepo } from "@utils/gitlab";
import { env } from "@utils/utils";

test.use({ source: "env", user: "env" });
// The cases share a mutable catalog; repetitions still run in parallel with their own catalogs.
test.describe.configure({ mode: "default" });

const branches = ["test/g", "us/ветка+fix&part=1#tag", "us/literal%2Fbranch"];
let repo: TempRepo;

test.describe("docportal branch checkout", () => {
	test.beforeAll(async ({ basePage }, workerInfo) => {
		repo = await createProject(nextTempRepoName(workerInfo.workerIndex));
		await commitFiles(
			repo.id,
			{
				".doc-root.yaml": `title: ${repo.name}\n`,
				"article.md": "---\ntitle: Checkout article\n---\n\nContent from master\n",
				"other.md": "---\ntitle: Other article\n---\n\nSecond article content\n",
			},
			"Seed branch checkout catalog",
		);
		for (const branch of branches) {
			const response = await fetch(
				`https://${env("GX_E2E_GIT_HOST")}/api/v4/projects/${repo.id}/repository/commits`,
				{
					method: "POST",
					headers: { "PRIVATE-TOKEN": env("GX_E2E_GIT_TOKEN"), "Content-Type": "application/json" },
					body: JSON.stringify({
						branch,
						start_branch: "master",
						commit_message: "Set branch-specific article content",
						actions: [
							{
								action: "update",
								file_path: "article.md",
								content: `---\ntitle: Checkout article\n---\n\nContent from ${branch}\n`,
							},
						],
					}),
				},
			);
			expect(response.ok, await response.text()).toBe(true);
		}

		const page = basePage.raw;
		await page.setViewportSize({ width: 1600, height: 900 });
		await basePage.goto("/");
		await page.getByRole("button", { name: "Add catalog" }).click();
		await page.getByRole("menuitem", { name: "Load existing" }).click();
		await page.getByRole("combobox").click();
		await page.getByRole("option", { name: env("GX_E2E_GIT_HOST"), exact: true }).click();
		await page.getByRole("combobox", { name: "Repository" }).click();
		await page.getByPlaceholder("Find", { exact: true }).fill(repo.name);
		const option = page.getByRole("option", { name: `${repo.group}/${repo.name}` });
		await expect(option).toBeVisible({ timeout: REMOTE_LIST });
		await option.click();
		await page.getByRole("button", { name: "Load", exact: true }).click();
		await expect(page.getByRole("button", { name: repo.name, exact: true })).toBeVisible({ timeout: CATALOG_OPEN });
	});

	test.afterAll(async ({ basePage }, testInfo) => {
		if (!repo) return;
		const response = await basePage.raw.request.post(
			`${testInfo.project.use.baseURL}/api/catalog/remove?catalogName=${repo.name}`,
		);
		expect(response.ok()).toBe(true);
		await deleteProject(repo.id);
	});

	for (const branch of branches) {
		test(`opens ${branch}, keeps it after reload and returns to master`, async ({ basePage }, testInfo) => {
			const page = basePage.raw;
			const basePath = new URL(testInfo.project.use.baseURL ?? "http://localhost:6003").pathname.replace(
				/\/$/,
				"",
			);
			await basePage.goto(`/${repo.name}/article`);
			const branchButton = page.getByRole("button", { name: "Current branch", exact: true });
			await expect(branchButton).toHaveText("master");
			await branchButton.click();
			await page.getByText(branch, { exact: true }).click();
			await expect(branchButton).toHaveText(branch, { timeout: GIT_CALL });
			await basePage.assertUrl(`${basePath}/${repo.name}/article`);
			await expect(page.getByRole("dialog", { name: "Error", exact: true })).toBeHidden();
			await branchButton.click();
			await expect(page.getByRole("dialog", { name: "Branches", exact: true })).toBeHidden();

			await page.reload();
			await expect(branchButton).toHaveText(branch);
			await expect(page.getByText(`Content from ${branch}`, { exact: true })).toBeVisible();
			await page.getByRole("button", { name: "Other article", exact: true }).click();
			await expect(page.getByText("Second article content", { exact: true })).toBeVisible();
			await expect(branchButton).toHaveText(branch);
			await basePage.assertUrl(`${basePath}/${repo.name}/other`);

			await branchButton.click();
			await page.getByText("master", { exact: true }).click();
			await expect(branchButton).toHaveText("master", { timeout: GIT_CALL });
			await branchButton.click();
			await page.getByRole("button", { name: "Checkout article", exact: true }).click();
			await expect(page.getByText("Content from master", { exact: true })).toBeVisible();
			await basePage.assertUrl(`${basePath}/${repo.name}/article`);
			await expect(page.getByRole("dialog", { name: "Error", exact: true })).toBeHidden();
		});
	}
});
