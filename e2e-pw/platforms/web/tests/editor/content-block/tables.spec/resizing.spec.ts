import { expect } from "@playwright/test";
import { Dropdown } from "@shared-pom/dropdown";
import { md } from "@utils/utils";
import { resizerTest } from "@web/tests/editor/content-block/tables.spec/resizer.fixture";

/**
 * The widths a drag produces depend on how wide the editor renders, and that differs between a CI
 * container and a developer's screen — the same table is 730px wide there and 741px here. Pinning
 * the exact numbers made these tests pass in exactly one environment.
 *
 * What the drag actually promises holds everywhere: the column left of the handle grows by the
 * distance dragged, a column the drag never moved gets no width of its own, and one that came in
 * with a width keeps it.
 */
const DRAG = 100;
const TOLERANCE = 10;

resizerTest.describe("Table resizing", () => {
	resizerTest(
		"a drag writes the column it moved, and leaves the rest without a width",
		async ({ editor, dragResizer, colWidths, renderedWidths }) => {
			await editor.setMarkdown(md`
			||||
			|-|-|-|
			||||
			||||
		`);

			const before = await renderedWidths();
			await dragResizer(DRAG, { cellIndex: 1, rowIndex: 1 });
			const after = await renderedWidths();

			// The column left of the handle grows by the distance dragged.
			expect(after[1]! - before[1]!).toBeGreaterThanOrEqual(DRAG - TOLERANCE);
			expect(after[1]! - before[1]!).toBeLessThanOrEqual(DRAG + TOLERANCE);

			// And nothing else on the row moves: an empty column laid out by content is as narrow as it
			// gets, and the table grows by the distance dragged instead of taking it from the others.
			expect([after[0], after[2]]).toEqual([before[0], before[2]]);

			// Only that column is written. The other two are laid out by the browser exactly as they
			// were, so a width for them would be a number in the article no one asked for.
			expect(await colWidths()).toEqual([null, after[1], null]);

			// A width is something Markdown can state now, so the resize leaves the table where it was.
			await editor.assertMarkdownContains("|---|---|---|");
		},
	);

	resizerTest(
		"the table is laid out after a reload exactly as the drag left it",
		async ({ editor, dragResizer, renderedWidths, sharedPage, catalogPage }) => {
			// Cells of unequal length: a column left to its content is the width of its text, so a reload
			// that dropped the width would lay the table out differently.
			await editor.setMarkdown(md`
			| Группа | Элемент | Пример |
			|---|---|---|
			| Inline | Объединённая ячейка на два столбца | Ещё текст |
		`);

			await dragResizer(DRAG, { cellIndex: 1, rowIndex: 1 });
			// The editor holds the resize in memory until a save; a reload without one loses it.
			await editor.forceSave();
			const afterDrag = await renderedWidths();

			await sharedPage.reload();
			await catalogPage.waitForLoad();
			// The article is rendered again from scratch here, which outlasts the action timeout.
			await sharedPage.getByTestId("table").waitFor({ timeout: 30_000 });

			// Every column comes back the width the drag left it -- the written one from the article, the
			// rest from their content.
			expect(await renderedWidths()).toEqual(afterDrag);
		},
	);

	resizerTest(
		"no column stays marked for deletion once the menu is done",
		async ({ editor, dragResizer, getCell, sharedPage }) => {
			const markedForDeletion = () =>
				sharedPage
					.getByTestId("table")
					// The open menu hides the rest of the page from assistive technology, the cells included.
					.getByRole("cell", { includeHidden: true })
					.evaluateAll(
						(cells: HTMLElement[]) => cells.filter((cell) => cell.classList.contains("delete")).length,
					);

			await editor.setMarkdown(md`
			||||
			|-|-|-|
			||||
			||||
		`);
			// Two columns get a width, so the menu carries both reset items -- the one that empties
			// the whole table is the one that collapses the menu under the pointer.
			await dragResizer(DRAG, { cellIndex: 0, rowIndex: 1 });
			await dragResizer(DRAG, { cellIndex: 1, rowIndex: 1 });

			const columnMenu = new Dropdown(
				sharedPage,
				sharedPage.getByTestId("qa-column-menu-1"),
				undefined,
				undefined,
				getCell({ rowIndex: 0, cellIndex: 1 }),
			);
			const openColumnMenu = () => columnMenu.open();

			await resizerTest.step("hovering the delete item paints the column", async () => {
				await openColumnMenu();
				await sharedPage.getByRole("menuitem", { name: "Delete entire column" }).hover();
				expect(await markedForDeletion()).toBeGreaterThan(0);

				await sharedPage.keyboard.press("Escape");
				expect(await markedForDeletion()).toBe(0);
			});

			await resizerTest.step("the menu collapsing under the pointer paints nothing", async () => {
				await openColumnMenu();

				// Resetting removes the items that offered it, so the menu shrinks and the delete item
				// slides under a pointer that never moved. A real pointer re-hit-tests on that; the
				// synthetic one needs the nudge below to do the same.
				const item = sharedPage.getByRole("menuitem", { name: "Reset all column widths" });
				const box = await item.boundingBox();
				await sharedPage.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
				await sharedPage.mouse.down();
				await sharedPage.mouse.up();
				await sharedPage.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 1);

				expect(await markedForDeletion()).toBe(0);
			});
		},
	);

	resizerTest(
		"the column menu resets one width, and every width of the table at once",
		async ({ editor, dragResizer, colWidths, renderedWidths, getCell, sharedPage }) => {
			await editor.setMarkdown(md`
			||||
			|-|-|-|
			||||
			||||
		`);
			const before = await renderedWidths();

			// A drag writes only the column it moved, so two of them are needed for a table that has
			// more than one width to drop.
			await dragResizer(DRAG, { cellIndex: 0, rowIndex: 1 });
			await dragResizer(DRAG, { cellIndex: 1, rowIndex: 1 });
			expect((await colWidths()).filter((width) => width !== null)).toHaveLength(2);

			// The controls of a column appear once the pointer enters one of its own cells.
			const openColumnMenu = (index: number) =>
				new Dropdown(
					sharedPage,
					sharedPage.getByTestId(`qa-column-menu-${index}`),
					undefined,
					undefined,
					getCell({ rowIndex: 0, cellIndex: index }),
				).open();

			await resizerTest.step("one column", async () => {
				await openColumnMenu(1);
				// The item names the width it is about to drop -- the only place the table admits to one.
				await sharedPage.getByRole("menuitem", { name: "Reset width" }).click();

				const widths = await colWidths();
				expect(widths[1]).toBeNull();
				expect(widths.filter((width) => width !== null)).toHaveLength(1);
				// The column goes back to the width of its content, whatever the column before it still holds.
				await expect.poll(async () => (await renderedWidths())[1]).toBe(before[1]);
			});

			await resizerTest.step("the rest of the table", async () => {
				// From a column with no width of its own: the table-wide reset is offered wherever
				// there is a width left to drop, not only in the column that holds it.
				await openColumnMenu(1);
				await sharedPage.getByRole("menuitem", { name: "Reset all column widths" }).click();

				expect((await colWidths()).filter((width) => width !== null)).toHaveLength(0);
				// Nothing of them is left in the source either.
				expect(await editor.markdown()).not.toContain("{width=");
			});
		},
	);

	resizerTest("resize table with empty and filled colWidth", async ({ editor, dragResizer, colWidths }) => {
		await editor.setMarkdown(
			'<table header="row">\n<colgroup><col width="161"/><col/><col width="223"/><col/></colgroup>\n<tr>\n<td>\n\nНаименование\n\n</td>\n<td>\n\nТип данных\n\n</td>\n<td>\n\nОбязательное поле\n\n</td>\n<td>\n\nКомментарий\n\n</td>\n</tr>\n<tr>\n<td>\n\nid\n\n</td>\n<td>\n\n`integer`\n\n</td>\n<td>\n\nДа\n\n</td>\n<td>\n\nId  отсутствия\n\n</td>\n</tr>\n<tr>\n<td>\n\nabsenceReason\n\n</td>\n<td>\n\n`nvarchar(500)`\n\n</td>\n<td>\n\nДа\n\n</td>\n<td>\n\nПричина отсутствия\n\n</td>\n</tr>\n<tr>\n<td>\n\nstatusId\n\n</td>\n<td>\n\n`nvarchar(50)`\n\n</td>\n<td>\n\nНет\n\n</td>\n<td>\n\nСсылка на статус\n\n</td>\n</tr>\n</table>',
		);

		await dragResizer(DRAG, { cellIndex: 1, rowIndex: 1 });

		const widths = await colWidths();
		expect(widths).toHaveLength(4);

		// Columns that came in with a width of their own are left alone.
		expect(widths[0]).toBe(161);
		expect(widths[2]).toBe(223);

		// The drag writes the column it grabbed, and the flexible column that paid for it keeps no
		// width: the browser lays it out the same either way.
		expect(widths[1]).toBeGreaterThan(0);
		expect(widths[3]).toBeNull();

		// The cells keep their content through the resize.
		await editor.assertMarkdownContains("Наименование");
		await editor.assertMarkdownContains("Ссылка на статус");
	});
});
