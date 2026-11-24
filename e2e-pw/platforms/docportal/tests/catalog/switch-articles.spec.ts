import { baseTest as test } from "@docportal/fixtures/base.fixture";
import { expect } from "@playwright/test";
import { CATALOG_OPEN } from "@utils/budgets";
import { getTestRepoInfoFromEnv } from "@utils/source";

// isolated: false sends the worker-shared page back to startUrl before each test; each test starts from
// the home page catalog card.
test.use({ source: "env", user: "env", isolated: false });

// The catalog folder takes its name from the cloned repository, so both come from the env.
const repo = getTestRepoInfoFromEnv();

const catalogs = [
	{ name: repo.testRepo, humanName: "Автотест", anchor: "Catalog" },
	{ name: repo.testRepoNoIndex, humanName: "No Index", anchor: "Article H1" },
] as const;

test.describe("switch articles", () => {
	test.describe.configure({ timeout: 300_000 });

	for (const { name, humanName, anchor } of catalogs) {
		test(name, async ({ basePage }) => {
			const page = basePage.raw;

			// Страница здесь worker-scoped, а фикстура docportal по умолчанию isolated: между
			// тестами она никуда не возвращается. Соседний тест уходит внутрь своего каталога, и
			// этот начинал оттуда, где кнопки нужного каталога просто нет — на CI это выглядело
			// как «кнопка не появилась», хотя ждать было нечего. Приводим страницу сами.
			await basePage.goto("/");

			const catalogButton = page.getByRole("button", { name: humanName });
			await catalogButton.click();

			const articles = page.locator("[data-qa^='catalog-navigation-']").filter({ hasText: anchor });

			// count() is a one-shot read with no auto-retry: assert on the locator first so the nav
			// tree is actually rendered before we snapshot its size.
			await expect(articles.first()).toBeVisible({ timeout: CATALOG_OPEN });

			let count = await articles.count();

			expect(count).toBeGreaterThan(0);

			for (let i = 0; i < count; i++) {
				const item = articles.nth(i);
				await item.click();

				// Признак перехода — подсветка пункта, ровно то же, что видит юзер. Ждать «страницу
				// вообще» здесь нечем: корень Next уже смонтирован, и проверка прошла бы до перехода.
				await expect(item.locator('[data-active="true"]')).toBeVisible();

				await basePage.assertNoModal();
				count = await articles.count();
			}
		});
	}
});
