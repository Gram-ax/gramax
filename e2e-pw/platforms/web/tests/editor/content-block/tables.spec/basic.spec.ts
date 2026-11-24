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

	editorTest(
		"a bullet list in a table cell is created, and Tab and Shift+Tab indent and unindent its item instead of moving to another cell",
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

			await editorTest.step("create bullet list in table", async () => {
				// Two items on one level, whatever indentation the table cell gives the list
				await editor.assertMarkdownContains(/^( *)- item1\n\1- item2$/m);
			});

			await editorTest.step(
				"Tab in list inside table cell should indent list item instead of navigating to next cell",
				async () => {
					await editor.press("Tab");
					// item2 nested one level (two spaces) under item1, whatever indentation the table cell gives the list
					await editor.assertMarkdownContains(/^( *)- item1\n\1 {2}- item2$/m);
				},
			);

			await editorTest.step(
				"Shift+Tab in list inside table cell should unindent list item instead of navigating to previous cell",
				async () => {
					await editor.press("Shift+Tab");
					// item2 back on the level of item1, whatever indentation the table cell gives the list
					await editor.assertMarkdownContains(/^( *)- item1\n\1- item2$/m);
				},
			);
		},
	);

	editorTest("create code block in table", async ({ editor }) => {
		await editor.setMarkdown(md`
			|(*)|  ||
			|-|-|-|
			||||
			||||
		`);
		await editor.clickToolbar("code");
		await editor.type("text");
		await editor.assertMarkdownContains(/<td>\n\s*```\n\s*text\n\s*```\n\s*<\/td>/);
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
		await editor.assertMarkdown(md`
			|  |  |  |
			|---|---|---|
			|  |  |  |
			|  |  |  |

			text after table
		`);
	});

	editorTest("exit complex table with rowspan", async ({ editor }) => {
		await editor.setMarkdown(
			'{% table header="row" %}\n\n---\n\n*  \n\n*  \n\n*  \n\n---\n\n*  \n\n*  \n\n*  \n\n---\n\n*  \n\n*  \n\n*  \n\n---\n\n*  \n\n*  \n\n*  {% rowspan=2 %}\n\n   (*)\n\n---\n\n*  \n\n*  \n\n{% /table %}',
		);
		await editor.press("Enter Enter");
		await editor.type("text after table");
		await editor.assertMarkdownContains(/<\/table>\n\ntext after table$/);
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

		// biome-ignore lint/plugin: written on release before the rule, the element has no accessible name to select by yet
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

	editorTest("table sorting", async ({ editor, sharedPage }) => {
		const tableMd =
			"| aboba1   | aboba2   | aboba3   |\n|----------|----------|----------|\n| abobus1  | abobus24 | abobus3  |\n| abobus12 | abobus22 | abobus23 |\n| abobus13 | abobus23 | abobus23 |";
		await editor.setMarkdown(tableMd);

		const sortedHeader = '<td sort="desc">aboba2</td>';
		const headers = editor.body.getByRole("row").first().getByRole("cell");
		// biome-ignore lint/plugin: written on release before the rule, the element has no accessible name to select by yet
		const firstSortedCell = sharedPage.locator(`table > tbody > tr:nth-of-type(2) > td:first-of-type`);
		await editorTest.step("sort the third column", async () => {
			// biome-ignore lint/plugin: written on release before the rule, the element has no accessible name to select by yet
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

		await editorTest.step("switch sorting to the second column", async () => {
			// biome-ignore lint/plugin: written on release before the rule, the element has no accessible name to select by yet
			const firstRow = sharedPage.locator(
				`table > tbody > tr:first-of-type > td:nth-of-type(2) > div > .button-container`,
			);
			const descendingButton = sharedPage.getByText("Descending");
			await openRowMenu(firstRow, descendingButton);
			await descendingButton.click();
			await editor.press("Escape");

			await expect(firstSortedCell).toHaveText("abobus1");
		});

		await editorTest.step("check table after reload", async () => {
			// Порядок сортировки сохраняется асинхронно; ждём индикатор, а не общую тишину.
			await expect(sharedPage.getByTestId("save-status")).toHaveAttribute("data-state", "saved");
			await sharedPage.reload();

			await expect(firstSortedCell).toHaveText("abobus1");
			const markdown = await editor.markdown();
			expect(markdown).toContain(sortedHeader);
			expect(markdown).not.toContain('<td sort="desc">aboba3</td>');
		});

		await editorTest.step("add a column before the sorted column", async () => {
			const addColumn = sharedPage.getByTestId("qa-add-column-0");
			await withHover(sharedPage.getByTestId("table"), () => addColumn.click());

			await expect(headers).toHaveCount(4);
			await expect(headers.nth(2)).toContainText("aboba2");
			await editor.assertMarkdownContains(sortedHeader);
		});

		await editorTest.step("delete a column before the sorted column", async () => {
			// biome-ignore lint/plugin: written on release before the rule, the element has no accessible name to select by yet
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

			await expect(headers).toHaveCount(3);
			await expect(headers.nth(1)).toContainText("aboba2");
			await editor.assertMarkdownContains(sortedHeader);
		});
	});
});
