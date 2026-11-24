import { homeTest } from "@web/fixtures/home.fixture";
import { expect, type Page } from "playwright/test";

const openCompareSettings = async (page: Page) => {
	const trigger = page.getByTestId("top-menu").getByRole("button").last();
	await expect(trigger).toBeVisible({ timeout: 90000 });
	await trigger.click({ force: true });
	await page.getByRole("menuitem", { name: /^(Settings|Настройки)$/ }).click();
	const dialog = page.getByRole("dialog");
	await expect(dialog).toBeVisible();
	await dialog.getByRole("button", { name: /^(Compare|Сравнение)$/ }).click();
	return dialog;
};

// The field title is not a <label>, and the slider sits several wrappers below it.
const fieldOf = (dialog: ReturnType<Page["getByRole"]>, title: RegExp) =>
	dialog.getByText(title).locator("xpath=ancestor::div[.//*[@role='slider']][1]");
const sliderOf = (dialog: ReturnType<Page["getByRole"]>, title: RegExp) => fieldOf(dialog, title).getByRole("slider");

homeTest.setTimeout(240000);

homeTest(
	"порог сворачивания — пользователю, алгоритм — разработчику, значение сохраняется",
	async ({ sharedPage, homePage }) => {
		await homePage.waitForLoad();
		const dialog = await openCompareSettings(sharedPage);

		await expect(dialog.getByText(/^(Highlight granularity|Детальность подсветки)$/)).toBeVisible();
		await expect(dialog.getByText(/^(Collapse threshold|Порог сворачивания)$/)).toBeVisible();

		const developer = dialog.locator('[data-qa="content-compare-developer"]');
		await expect(dialog.getByText(/^(Paragraph matching|Сопоставление абзацев)$/)).toBeHidden();
		await developer.click();
		await expect(dialog.getByText(/^(Paragraph matching|Сопоставление абзацев)$/)).toBeVisible();
		await expect(dialog.getByText(/^(Update delay|Задержка обновления)$/)).toBeVisible();
		await expect(dialog.getByText(/^(Noise threshold|Порог шума)$/)).toBeVisible();

		// Keyboard, not drag: independent of slider geometry.
		const threshold = sliderOf(dialog, /^(Collapse threshold|Порог сворачивания)$/);
		await threshold.focus();
		await sharedPage.keyboard.press("End");
		await expect(threshold).toHaveAttribute("aria-valuenow", "1");

		await sharedPage.getByRole("button", { name: /^(Save|Сохранить)$/ }).click();
		await expect(sharedPage.getByRole("dialog")).toBeHidden({ timeout: 10000 });

		await sharedPage.reload();
		const reopened = await openCompareSettings(sharedPage);
		await expect(sliderOf(reopened, /^(Collapse threshold|Порог сворачивания)$/)).toHaveAttribute(
			"aria-valuenow",
			"1",
		);

		await fieldOf(reopened, /^(Collapse threshold|Порог сворачивания)$/)
			.getByRole("button", { name: /reset|сброс/i })
			.click();
		await expect(sliderOf(reopened, /^(Collapse threshold|Порог сворачивания)$/)).toHaveAttribute(
			"aria-valuenow",
			"0.5",
		);
		await sharedPage.getByRole("button", { name: /^(Save|Сохранить)$/ }).click();
		await expect(sharedPage.getByRole("dialog")).toBeHidden({ timeout: 10000 });
	},
);
