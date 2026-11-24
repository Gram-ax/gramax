import { baseTest as test } from "@docportal/fixtures/base.fixture";
import { expect } from "@playwright/test";
import { CATALOG_OPEN, REMOTE_LIST } from "@utils/budgets";
import { getTestRepoInfoFromEnv } from "@utils/source";

test.use({ source: "env", user: "env" });

const repo = getTestRepoInfoFromEnv();

const catalogs = [
	{ name: "test-catalog", repoName: repo.testRepo, expectedButton: "Автотест" },
	{ name: "test-catalog-no-index", repoName: repo.testRepoNoIndex, expectedButton: "No Index" },
];

test.describe("prepare tests: clone required test catalogs", () => {
	for (const { name, repoName, expectedButton } of catalogs) {
		test(name, async ({ basePage }) => {
			const page = basePage.raw;

			if (await page.getByRole("button", { name: expectedButton }).isVisible()) {
				return;
			}

			await page.getByTestId("add-catalog").click();
			await page.getByRole("menuitem", { name: "Load existing" }).click();

			await page.getByRole("combobox").click();
			await page.getByRole("option", { name: "GitLab" }).click();

			await page.getByRole("combobox", { name: "Repository" }).click();
			await page.getByPlaceholder("Find").fill(repoName);

			// Список репозиториев приходит с сервера — ждём саму строку, а не «страницу вообще».
			const repoOption = page.getByRole("option", { name: `${repo.group}/${repoName}` });
			await expect(repoOption).toBeVisible({ timeout: REMOTE_LIST });
			await repoOption.click();

			await page.getByRole("button", { name: "Load" }).click();

			// Клон на холодном кеше занимает десятки секунд, поэтому здесь свой бюджет. Наблюдаемый
			// признак готовности один — кнопка каталога; промежуточных ожиданий не нужно.
			await expect(page.getByRole("button", { name: expectedButton })).toBeVisible({ timeout: CATALOG_OPEN });
		});
	}
});
