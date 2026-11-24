import { expect } from "@playwright/test";
import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

const SHOTS_DIR = process.env.GX_E2E_SHOTS_DIR;

editorTest.describe("Table header filter button", () => {
	editorTest("empty header cell has no filter button and takes the cursor", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(md`
			Абзац над таблицей

			||||
			|-|-|-|
			||||
			||||
		`);
		const table = sharedPage.getByRole("table");
		const headerCell = table.getByRole("row").first().getByRole("cell").nth(1);
		await headerCell.hover();
		await expect(headerCell.getByRole("button")).toHaveCount(0);
		if (SHOTS_DIR) await table.screenshot({ path: `${SHOTS_DIR}/final-empty.png` });

		await headerCell.click();
		await expect(sharedPage.getByRole("menu")).toHaveCount(0);
		await editor.type("x");
		await expect(headerCell).toHaveText("x");
		await expect(headerCell.getByRole("button")).toHaveCount(1);
	});

	editorTest("filled header shows the button only in the hovered cell", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(md`
			Абзац над таблицей

			| № | Название | Статус | Комментарий |
			|-|-|-|-|
			| 1 | Тест | Да | Короткий |
			| 2 | Проверка фильтра | Нет | |
		`);
		const table = sharedPage.getByRole("table");
		const headerCells = table.getByRole("row").first().getByRole("cell");
		await headerCells.nth(2).hover();

		const opacity = (index: number) =>
			headerCells
				.nth(index)
				.getByRole("button")
				.evaluate((el) => getComputedStyle(el).opacity);
		await expect.poll(() => opacity(2)).toBe("0.5");
		await expect.poll(() => opacity(1)).toBe("0");
		if (SHOTS_DIR) await table.screenshot({ path: `${SHOTS_DIR}/final-filled.png` });
	});
});
