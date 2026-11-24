import { expect, type Locator } from "@playwright/test";
import { Dropdown } from "@shared-pom/dropdown";
import { HOVER_REVEAL } from "@utils/budgets";
import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

// A table control is revealed by a mousemove over its cell and hidden again by every row
// mutation inside the table, with nothing to bring it back until the next mousemove. A sorted
// table drops a <tr> a frame or two after the hover, so a control that is visible right now can
// be gone by the next action — re-hover and retry the whole interaction, not just the wait.
const withHover = async (cell: Locator, action: () => Promise<void>) => {
	await expect(async () => {
		await cell.hover();
		await action();
	}).toPass({ timeout: 10_000 });
};

/**
 * Открывает меню строки таблицы: наводится, жмёт и проверяет, что меню появилось.
 *
 * Контрол живёт только под курсором, и любая перерисовка таблицы снимает reveal — тогда `click()`
 * ждёт видимости до самого таймаута, хотя вернуть элемент могло бы одно повторное наведение. Так
 * этот тест и флакал («Dropdown trigger should be visible», `locator.click: Timeout`).
 *
 * Условие выхода — открытое меню, а не состоявшийся клик: клик по этому контролу переключающий,
 * и слепой ретрай закрыл бы то, что открыла прошлая попытка. Уже открытое меню попытка не трогает.
 */
const openRowMenu = async (control: Locator, menuItem: Locator) => {
	await expect(async () => {
		if (await menuItem.isVisible()) return;
		await control.hover();
		await control.click({ timeout: 2_000 });
		await expect(menuItem).toBeVisible({ timeout: 2_000 });
	}).toPass({ timeout: HOVER_REVEAL });
};

editorTest.describe("Table", () => {
	editorTest("fill table with hotkeys", async ({ editor }) => {
		await editor.setMarkdown(md`
			|(*)|  ||
			|-|-|-|
			||||
			||||
		`);
		await editor.press(
			"a ArrowDown b ArrowRight b ArrowDown Shift+Tab c Tab c Tab c ArrowUp b ArrowUp ArrowLeft a Tab a",
		);
		await editor.assertMarkdown(md`
			| a | a | a |
			|---|---|---|
			| b | b | b |
			| c | c | c |
		`);
	});

	editorTest("create bullet list in table", async ({ editor }) => {
		await editor.setMarkdown(md`
			|(*)|  ||
			|-|-|-|
			||||
			||||
		`);
		await editor.type("- text");
		await editor.press("Enter");
		await editor.type("test");
		await editor.assertMarkdownContains("- text");
		await editor.assertMarkdownContains("- test");
	});

	editorTest("create code block in table", async ({ editor }) => {
		await editor.setMarkdown(md`
			|(*)|  ||
			|-|-|-|
			||||
			||||
		`);
		await editor.clickToolbar("code");
		await editor.type("text");
		await editor.assertMarkdownContains("```");
		await editor.assertMarkdownContains("text");
	});

	editorTest("exit table with double Enter", async ({ editor }) => {
		await editor.setMarkdown(md`
			||||
			|-|-|-|
			||||
			|||(*)|
		`);
		await editor.press("Enter Enter");
		await editor.type("text after table");
		await editor.assertMarkdownContains("text after table");
	});

	editorTest("column controls come back after text in a cell is deleted", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(md`
			| Срок | Стоимость |
			|-|-|
			| ~2 мес.(*) | ~2,8 млн |
		`);
		await editor.press("Enter");
		await editor.type("q");
		await editor.press("Enter");
		await editor.type("w");
		await editor.press("Backspace");

		await sharedPage.getByRole("cell", { name: "Стоимость" }).hover();
		await expect(sharedPage.getByTestId("qa-column-menu-1")).toBeVisible();
	});

	editorTest("exit complex table with rowspan", async ({ editor }) => {
		await editor.setMarkdown(
			'{% table header="row" %}\n\n---\n\n*  \n\n*  \n\n*  \n\n---\n\n*  \n\n*  \n\n*  \n\n---\n\n*  \n\n*  \n\n*  \n\n---\n\n*  \n\n*  \n\n*  {% rowspan=2 %}\n\n   (*)\n\n---\n\n*  \n\n*  \n\n{% /table %}',
		);
		await editor.press("Enter Enter");
		await editor.type("text after table");
		await editor.assertMarkdownContains("text after table");
	});

	editorTest("add rows", async ({ editor, sharedPage }) => {
		await editor.setMarkdown('{% table header="row" %}\n\n---\n\n*  {% align="center" %}\n\n  \n\n{% /table %}');

		await editorTest.step("above table", async () => {
			await sharedPage.getByTestId("table").hover();
			await sharedPage.getByTestId("qa-add-row-0").click();
		});

		await editorTest.step("below table", async () => {
			await sharedPage.getByTestId("table").hover();
			await sharedPage.getByTestId("qa-add-row-down").click();
		});

		// The centred column reads the same in Markdown, so the table needs no extended form.
		await editor.assertMarkdown(md`
			|  |
			|:---:|
			|  |
			|  |
		`);
	});

	// #965: Enter before the table shifts it down without changing the table node itself, and the
	// "+" between the columns must still insert where it is drawn. The reload mounts the table from
	// the saved article, as the user opens it.
	editorTest("add column after a paragraph is inserted above the table", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(md`
			before

			| a | b | c |
			|---|---|---|
			| 1 | 2 | 3 |
		`);
		await expect(sharedPage.getByTestId("save-status")).toHaveAttribute("data-state", "saved");
		await sharedPage.reload();
		const before = editor.body.getByText("before", { exact: true });
		await expect(before).toBeVisible();
		await before.click();
		await editor.press("End Enter");

		const addColumn = sharedPage.getByTestId("qa-add-column-1");
		await withHover(sharedPage.getByTestId("table"), () => addColumn.click());

		await editor.assertMarkdownContains("| a | b |  | c |\n|---|---|---|---|\n| 1 | 2 |  | 3 |");
	});

	editorTest("sort column after a paragraph is inserted above the table", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(md`
			before

			| x |
			|---|
			| 1 |
			| 2 |
		`);
		await expect(sharedPage.getByTestId("save-status")).toHaveAttribute("data-state", "saved");
		await sharedPage.reload();
		const before = editor.body.getByText("before", { exact: true });
		await expect(before).toBeVisible();
		await before.click();
		await editor.press("End Enter");

		const headerButton = sharedPage.locator(
			"table > tbody > tr:first-of-type > td:first-of-type > div > .button-container",
		);
		const descendingButton = sharedPage.getByText("Descending");
		await openRowMenu(headerButton, descendingButton);
		await descendingButton.click();
		await editor.press("Escape");

		await editor.assertMarkdownContains('<td sort="desc">x</td>');
	});

	editorTest("insert table from heading via toolbar", async ({ editor }) => {
		const tableMd = md`
			|  |  |  |
			|---|---|---|
			|  |  |  |
			|  |  |  |
		`;

		await editorTest.step("replace empty heading", async () => {
			await editor.setMarkdown("## (*)");
			await editor.clickToolbar("table");
			await editor.assertMarkdown(tableMd);
		});

		await editorTest.step("insert after heading with text", async () => {
			await editor.setMarkdown("## Heading(*)");
			await editor.clickToolbar("table");
			await editor.assertMarkdown(md`
				## Heading

				|  |  |  |
				|---|---|---|
				|  |  |  |
				|  |  |  |
			`);
		});
	});

	editorTest(
		"Tab in list inside table cell should indent list item instead of navigating to next cell",
		async ({ editor }) => {
			await editor.setMarkdown(md`
			|(*)|  ||
			|-|-|-|
			||||
			||||
		`);
			await editor.type("- item1");
			await editor.press("Enter");
			await editor.type("item2");
			await editor.press("Tab");
			await editor.assertMarkdownContains("  - item2");
		},
	);

	editorTest(
		"Shift+Tab in list inside table cell should unindent list item instead of navigating to previous cell",
		async ({ editor }) => {
			await editor.setMarkdown(md`
			|(*)|  ||
			|-|-|-|
			||||
			||||
		`);
			await editor.type("- item1");
			await editor.press("Enter");
			await editor.type("item2");
			await editor.press("Tab");
			await editor.press("Shift+Tab");
			await editor.assertMarkdownContains("- item1");
			await editor.assertMarkdownContains("- item2");
			const markdown = await editor.markdown();
			expect(markdown).not.toContain("   -  item2");
		},
	);

	editorTest("cell aggregation shows sum", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(
			'<table header="none">\n<tr>\n<td aggregation="sum">\n\n11\n\n</td>\n<td>\n\n\n\n</td>\n<td>\n\n\n\n</td>\n</tr>\n<tr>\n<td>\n\n11\n\n</td>\n<td>\n\n\n\n</td>\n<td>\n\n\n\n</td>\n</tr>\n<tr>\n<td>\n\n11\n\n</td>\n<td>\n\n\n\n</td>\n<td>\n\n\n\n</td>\n</tr>\n</table>',
		);
		await expect(sharedPage.getByText("33")).toBeVisible();
	});

	editorTest("table sorting", async ({ editor, sharedPage }) => {
		const tableMd =
			"| aboba1   | aboba2   | aboba3   |\n|----------|----------|----------|\n| abobus1  | abobus24 | abobus3  |\n| abobus12 | abobus22 | abobus23 |\n| abobus13 | abobus23 | abobus23 |";
		await editor.setMarkdown(tableMd);

		const firstSortedCell = sharedPage.locator(`table > tbody > tr:nth-of-type(2) > td:first-of-type`);
		await editorTest.step("sort first col", async () => {
			const firstRow = sharedPage.locator(
				`table > tbody > tr:first-of-type > td:nth-of-type(3) > div > .button-container`,
			);
			const descendingButton = sharedPage.getByText("Descending");
			await openRowMenu(firstRow, descendingButton);
			await descendingButton.click();
			await editor.press("Escape");

			// toHaveText ретраится сам; textContent() — одноразовое чтение, ради него и стоял sleep.
			await expect(firstSortedCell).toHaveText("abobus12");
		});

		await editorTest.step("sort second col", async () => {
			const firstRow = sharedPage.locator(
				`table > tbody > tr:first-of-type > td:nth-of-type(2) > div > .button-container`,
			);
			const descendingButton = sharedPage.getByText("Descending");
			await openRowMenu(firstRow, descendingButton);
			await descendingButton.click();
			await editor.press("Escape");

			await expect(firstSortedCell).toHaveText("abobus13");
		});

		await editorTest.step("check table after reload", async () => {
			// Порядок сортировки сохраняется асинхронно; ждём индикатор, а не общую тишину.
			await expect(sharedPage.getByTestId("save-status")).toHaveAttribute("data-state", "saved");
			await sharedPage.reload();

			await expect(firstSortedCell).toHaveText("abobus13");
		});

		await editorTest.step("add column", async () => {
			const expectedMdContent = `<table header="row" sortingOrder="3,1">`;
			const addColumn = sharedPage.getByTestId("qa-add-column-1");
			await withHover(sharedPage.getByTestId("table"), () => addColumn.click());

			await editor.assertMarkdownContains(expectedMdContent);
		});

		await editorTest.step("delete column", async () => {
			const expectedMdContent = `<table header="row" sortingOrder="2,0">`;

			const firstColumnHeader = sharedPage.locator(
				`table > tbody > tr:first-of-type > td:first-of-type > div > .button-container`,
			);
			await firstColumnHeader.hover();
			// Кнопку меню столбца проявляет наведение на ячейку — передаём её, чтобы потерянный
			// reveal можно было вернуть: наведение на саму скрытую кнопку ничего не даёт.
			const dropdown = new Dropdown(
				sharedPage,
				sharedPage.getByTestId("qa-column-menu-0").nth(0),
				undefined,
				undefined,
				firstColumnHeader,
			);

			await dropdown.open();
			await dropdown.findItemByTitle("Delete entire column").then((item) => item.click());

			await editor.assertMarkdownContains(expectedMdContent);
		});
	});
});
