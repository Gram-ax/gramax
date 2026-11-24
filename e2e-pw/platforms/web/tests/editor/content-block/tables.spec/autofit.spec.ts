import { readFileSync } from "node:fs";
import { expect, type Locator, type Page } from "@playwright/test";
import type { Editor } from "@tiptap/core";
import { md } from "@utils/utils";
import type { ArticleEditorPom } from "@web/pom/editor.pom";
import { resizerTest } from "@web/tests/editor/content-block/tables.spec/resizer.fixture";

const IMAGE_BYTES = readFileSync(new URL("../data/img-wide.png", import.meta.url));

const LONG_WORD = "Слово".repeat(16);

resizerTest.use({
	files: {
		editor: {
			"untitled.md": "",
			"doc-root.yml": "syntax: xml\n",
			"wide.png": Array.from(IMAGE_BYTES),
		},
	},
});

const table = (page: Page) => page.getByTestId("table").first();

// Lines of the text itself: a block box starts above its first line box, so element rects would add one.
const lineCount = (cell: Locator) =>
	cell.evaluate((element) => {
		const tops = new Set<number>();
		const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
		for (let text = walker.nextNode(); text; text = walker.nextNode()) {
			const range = document.createRange();
			range.selectNodeContents(text);
			for (const rect of Array.from(range.getClientRects())) tops.add(Math.round(rect.top));
		}
		return tops.size;
	});

// prosemirror-view takes a caret set by a click into its state a moment later; a key pressed before that
// acts on the previous caret.
const clickIntoCell = async (editor: ArticleEditorPom, text: string) => {
	await editor.proseMirror.getByText(text, { exact: true }).click();
	await expect
		.poll(() =>
			editor.proseMirror.evaluate(
				(node) => (node as HTMLElement & { editor: Editor }).editor.state.selection.$from.parent.textContent,
			),
		)
		.toBe(text);
};

/** Row and column of the cell the editor's own selection sits in; `null` outside a table. */
const caretCell = (editor: ArticleEditorPom) =>
	editor.proseMirror.evaluate((node) => {
		const { $from } = (node as HTMLElement & { editor: Editor }).editor.state.selection;
		for (let depth = $from.depth; depth > 1; depth--) {
			const role = $from.node(depth).type.spec.tableRole;
			if (role === "cell" || role === "header_cell")
				return { row: $from.index(depth - 2), cell: $from.index(depth - 1) };
		}
		return null;
	});

// biome-ignore lint/plugin: the table's scroll container is a bare div with no role to select it by
const scroller = (page: Page) => table(page).locator("xpath=ancestor::div[contains(@class,'scrollableContent')][1]");

const dragBorder = async (cell: Locator, deltaX: number, whileDragging?: () => Promise<void>) => {
	const box = (await cell.boundingBox())!;
	const x = box.x + box.width;
	const y = box.y + box.height / 2;

	await cell.dispatchEvent("mousemove", { clientX: x, clientY: y, bubbles: true });
	await cell.dispatchEvent("mousedown", { clientX: x, clientY: y, bubbles: true });
	await cell.dispatchEvent("mousemove", { clientX: x + deltaX, clientY: y, bubbles: true, buttons: 1, which: 1 });
	await whileDragging?.();
	await cell.dispatchEvent("mouseup", { clientX: x + deltaX, clientY: y, bubbles: true });
};

resizerTest.describe("Table columns laid out by content", () => {
	resizerTest(
		"a column that was never dragged is as wide as its content",
		async ({ editor, sharedPage, renderedWidths, getCell }) => {
			await editor.setMarkdown(md`
			Абзац над таблицей

			| 1 | Название | Статус |
			|---|---|---|
			| 2 | Тест | Да |
		`);

			const article = (await editor.body.getByText("Абзац над таблицей").boundingBox())!;
			const tableBox = (await table(sharedPage).boundingBox())!;
			expect(tableBox.width).toBeLessThan(article.width / 2);
			// A narrow table starts where the text does, not in the middle of the article.
			expect(Math.abs(tableBox.x - article.x)).toBeLessThanOrEqual(1);
			const [number, , status] = await renderedWidths();
			expect(number).toBeLessThan(status!);

			await editor.setMarkdown(md`
			| 1 | Название | ${"длинное описание ".repeat(30)} |
			|---|---|---|
			| 2 | Тест | Да |
		`);

			// The table grows with the text up to the article and wraps it there -- never inside a word.
			expect(await scroller(sharedPage).evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
				true,
			);
			expect(await lineCount(getCell({ rowIndex: 0, cellIndex: 1 }))).toBe(1);
			expect(await lineCount(getCell({ rowIndex: 0, cellIndex: 2 }))).toBeGreaterThan(1);
		},
	);

	resizerTest("a click into an empty column puts the caret in its cell", async ({ editor, getCell }) => {
		await editor.setMarkdown(md`
			||||
			|-|-|-|
			||||
		`);

		// A body cell: the header one carries the column menu in its middle.
		for (const cell of [0, 1, 2]) {
			await getCell({ rowIndex: 1, cellIndex: cell }).click();
			await expect.poll(() => caretCell(editor)).toEqual({ row: 1, cell });
		}
	});

	resizerTest(
		"a column squeezed to the limit still takes a click and keeps its width after a reload",
		async ({ editor, sharedPage, catalogPage, getCell, colWidths }) => {
			await editor.setMarkdown(md`
			| № | Название |
			|---|---|
			| 1 | Тест |
		`);

			await dragBorder(getCell({ rowIndex: 0, cellIndex: 0 }), -500);
			const [squeezed] = await colWidths();
			expect(squeezed, "the drag gives the column a width of its own").not.toBeNull();
			await getCell({ rowIndex: 1, cellIndex: 0 }).click();
			await expect.poll(() => caretCell(editor)).toEqual({ row: 1, cell: 0 });

			await editor.forceSave();
			await sharedPage.reload();
			await catalogPage.waitForLoad();
			await table(sharedPage).waitFor({ timeout: 30_000 });

			expect((await colWidths())[0]).toBe(squeezed);
			await getCell({ rowIndex: 1, cellIndex: 0 }).click();
			await expect.poll(() => caretCell(editor)).toEqual({ row: 1, cell: 0 });
		},
	);

	resizerTest(
		"a table too wide for the article scrolls and keeps every word whole",
		async ({ editor, sharedPage, getCell }) => {
			const header = Array.from({ length: 12 }, (_, i) => `Колонка${i + 1}`);
			await editor.setMarkdown(
				[
					`| ${header.join(" | ")} |`,
					`|${"---|".repeat(12)}`,
					`| ${header.map(() => "Значение").join(" | ")} |`,
				].join("\n"),
			);

			expect(await scroller(sharedPage).evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(
				true,
			);
			for (let cellIndex = 0; cellIndex < 12; cellIndex++)
				expect(await lineCount(getCell({ rowIndex: 0, cellIndex }))).toBe(1);
		},
	);

	resizerTest(
		"a dragged column holds its width whatever it holds",
		async ({ editor, sharedPage, renderedWidths }) => {
			await editor.setMarkdown(
				[
					'<table header="row">',
					'<colgroup><col width="150"/><col/></colgroup>',
					"<tr>\n<td>\n\nКолонка\n\n</td>\n<td>\n\nСоседняя\n\n</td>\n</tr>",
					'<tr>\n<td>\n\n<image src="./wide.png" alt="wide" />\n\n</td>\n<td>\n\nа\n\n</td>\n</tr>',
					`<tr>\n<td>\n\n\`\`\`\nconst line = "${"x".repeat(120)}";\n\`\`\`\n\n</td>\n<td>\n\nб\n\n</td>\n</tr>`,
					`<tr>\n<td>\n\n${LONG_WORD}\n\n</td>\n<td>\n\nв\n\n</td>\n</tr>`,
					`<tr>\n<td>\n\n| ${"вложенная колонка | ".repeat(6)}\n|${"---|".repeat(6)}\n| ${"значение | ".repeat(6)}\n\n</td>\n<td>\n\nг\n\n</td>\n</tr>`,
					"</table>",
				].join("\n"),
			);

			const image = sharedPage.getByRole("img", { name: "wide" });
			await expect(image).toBeVisible();

			expect(Math.abs((await renderedWidths())[0]! - 150)).toBeLessThanOrEqual(1);

			const imageBox = (await image.boundingBox())!;
			expect(imageBox.width).toBeLessThan(150);
			expect(Math.abs(imageBox.width / imageBox.height - 3)).toBeLessThan(0.1);

			// A row added later is held by the same width: the column carries it, not the cell.
			await clickIntoCell(editor, "г");
			await editor.press("Tab");
			await editor.type(LONG_WORD);
			expect(Math.abs((await renderedWidths())[0]! - 150)).toBeLessThanOrEqual(1);
		},
	);

	resizerTest(
		"a column follows the pointer while dragged, narrower than its content",
		async ({ editor, renderedWidths, getCell }) => {
			await editor.setMarkdown(md`
			| ${LONG_WORD} | Б |
			|---|---|
			| 1 | 2 |
		`);

			const before = (await renderedWidths())[0]!;
			let during = 0;
			await dragBorder(getCell({ rowIndex: 0, cellIndex: 0 }), -200, async () => {
				during = (await renderedWidths())[0]!;
			});

			expect(Math.abs(during - (before - 200))).toBeLessThanOrEqual(1);
		},
	);

	resizerTest(
		"a click on the border without a move changes nothing",
		async ({ editor, sharedPage, getCell, colWidths, renderedWidths }) => {
			await editor.setMarkdown(md`
			| А | Б |
			|---|---|
			| 1 | 2 |
		`);
			await editor.forceSave();
			const before = await editor.markdown();
			const widthsBefore = await renderedWidths();

			const cell = getCell({ rowIndex: 0, cellIndex: 0 });
			const box = (await cell.boundingBox())!;
			const point = { clientX: box.x + box.width, clientY: box.y + box.height / 2, bubbles: true };
			await cell.dispatchEvent("mousemove", point);
			await cell.dispatchEvent("mousedown", point);
			// Pressed, before any move: the column must not collapse under the mark of the drag.
			expect(await renderedWidths()).toEqual(widthsBefore);
			await cell.dispatchEvent("mouseup", point);

			expect(await renderedWidths()).toEqual(widthsBefore);
			// And the <col> is handed back to the article, which holds no width for it.
			// biome-ignore lint/plugin: a <col> has no role to select it by
			const firstCol = table(sharedPage).locator(":scope > colgroup > col").first();
			expect(await firstCol.evaluate((col: HTMLElement) => col.style.width)).toBe("");
			expect(await colWidths()).toEqual([null, null]);
			expect(await editor.markdown()).toBe(before);
		},
	);

	resizerTest(
		"a double click on the border hands the column back to its content",
		async ({ editor, getCell, colWidths, dragResizer }) => {
			await editor.setMarkdown(md`
			| А | Б |
			|---|---|
			| 1 | 2 |
		`);
			await dragResizer(100, { rowIndex: 0, cellIndex: 0 });
			expect((await colWidths())[0]).not.toBeNull();

			const cell = getCell({ rowIndex: 0, cellIndex: 0 });
			const box = (await cell.boundingBox())!;
			const point = { clientX: box.x + box.width, clientY: box.y + box.height / 2, bubbles: true };
			await cell.dispatchEvent("mousemove", point);
			await cell.dispatchEvent("dblclick", point);

			expect(await colWidths()).toEqual([null, null]);
			expect(await editor.markdown()).not.toContain("{width=");
		},
	);

	resizerTest(
		"a stuck header keeps the columns of the table under it, also when scrolled sideways",
		async ({ editor, sharedPage, renderedWidths }) => {
			const header = Array.from({ length: 12 }, (_, i) => `Колонка${i + 1}`);
			const rows = Array.from(
				{ length: 80 },
				(_, i) => `| ${header.map(() => `Значение ${i + 1}`).join(" | ")} |`,
			);
			await editor.setMarkdown([`| ${header.join(" | ")} |`, `|${"---|".repeat(12)}`, ...rows].join("\n"));

			const headerTextHeights = () =>
				table(sharedPage)
					.getByRole("row")
					.first()
					.getByRole("cell")
					.evaluateAll((cells: HTMLElement[]) =>
						cells.map((cell) => Math.round(cell.firstElementChild!.getBoundingClientRect().height)),
					);
			const widthsBefore = await renderedWidths();
			const headerHeightsBefore = await headerTextHeights();
			// biome-ignore lint/plugin: the sticky wrapper is a bare div with no role, its state only a data attribute
			const wrapper = sharedPage.locator(".sticky-table-wrapper").first();

			await table(sharedPage).hover();
			await expect
				.poll(
					async () => {
						await sharedPage.mouse.wheel(0, 400);
						return wrapper.getAttribute("data-sticky-row-active");
					},
					{ message: "the header sticks once the table is scrolled under it" },
				)
				.toBe("true");

			expect(await renderedWidths()).toEqual(widthsBefore);
			// Not a word of the header breaks once it sticks.
			expect(await headerTextHeights()).toEqual(headerHeightsBefore);

			const edges = (row: number) =>
				table(sharedPage)
					.getByRole("row")
					.nth(row)
					.getByRole("cell")
					.evaluateAll((cells: HTMLElement[]) =>
						cells.map((cell) => {
							const { left, right } = cell.getBoundingClientRect();
							return [Math.round(left), Math.round(right)];
						}),
					);
			const expectHeaderOverBody = async () => {
				const headerEdges = await edges(0);
				const bodyEdges = await edges(40);
				headerEdges.forEach(([left, right], i) => {
					expect(Math.abs(left! - bodyEdges[i]![0]!)).toBeLessThanOrEqual(1);
					expect(Math.abs(right! - bodyEdges[i]![1]!)).toBeLessThanOrEqual(1);
				});
			};
			await expectHeaderOverBody();

			// Sideways the stuck header goes along with the body.
			await scroller(sharedPage).evaluate((element) => {
				element.scrollLeft = 200;
			});
			await expect
				.poll(() =>
					table(sharedPage)
						.getByRole("row")
						.first()
						.evaluate((row) => row.scrollLeft),
				)
				.toBe(200);
			await expectHeaderOverBody();
		},
	);

	resizerTest(
		"a table with every width set keeps them, and its content gives way",
		async ({ editor, sharedPage, renderedWidths }) => {
			await editor.setMarkdown(
				[
					'<table header="row">',
					'<colgroup><col width="150"/><col width="200"/></colgroup>',
					"<tr>\n<td>\n\nПервая\n\n</td>\n<td>\n\nВторая\n\n</td>\n</tr>",
					'<tr>\n<td>\n\n<image src="./wide.png" alt="wide" />\n\n</td>\n<td>\n\nа\n\n</td>\n</tr>',
					"</table>",
				].join("\n"),
			);

			const image = sharedPage.getByRole("img", { name: "wide" });
			await expect(image).toBeVisible();

			const [first, second] = await renderedWidths();
			expect(Math.abs(first! - 150)).toBeLessThanOrEqual(1);
			expect(Math.abs(second! - 200)).toBeLessThanOrEqual(1);
			expect((await image.boundingBox())!.width).toBeLessThan(150);
		},
	);

	resizerTest("the column controls stay on the columns as the text moves them", async ({ editor, sharedPage }) => {
		// The second column sets the height of the row, so the text moving the columns leaves the tbody's
		// size alone: only the columns themselves tell the controls that they moved.
		const tall = Array.from({ length: 10 }, (_, i) => `\n\n${i + 1}`).join("");
		await editor.setMarkdown(
			[
				'<table header="row">',
				`<tr>\n<td>\n\nПервая\n\n</td>\n<td>${tall}\n\n</td>\n<td>\n\n${"описание ".repeat(30)}\n\n</td>\n</tr>`,
				"<tr>\n<td>\n\nа\n\n</td>\n<td>\n\nб\n\n</td>\n<td>\n\nв\n\n</td>\n</tr>",
				"</table>",
			].join("\n"),
		);

		const tbodyHeight = () =>
			table(sharedPage)
				.getByRole("rowgroup")
				.filter({ has: sharedPage.getByRole("cell") })
				.evaluate((tbody) => tbody.getBoundingClientRect().height);
		const heightBefore = await tbodyHeight();
		await clickIntoCell(editor, "Первая");
		await editor.press("End");
		await editor.type(" колонка");
		expect(await tbodyHeight()).toBe(heightBefore);

		const edgesOf = (locator: Locator) =>
			locator.evaluateAll((elements: HTMLElement[]) =>
				elements.map((element) => {
					const { left, right } = element.getBoundingClientRect();
					return [Math.round(left), Math.round(right)];
				}),
			);

		await expect
			.poll(async () => {
				const cells = await edgesOf(table(sharedPage).getByRole("row").first().getByRole("cell"));
				// biome-ignore lint/plugin: the column controls sit in bare divs with no role to select them by
				const columnControls = sharedPage.locator(
					".controls-container-horizontal > .plus-actions-container:not([data-col-number='-1'])",
				);
				const controls = await edgesOf(columnControls);
				return cells.every(
					([left, right], i) =>
						Math.abs(left! - controls[i]![0]!) <= 2 && Math.abs(right! - controls[i]![1]!) <= 2,
				);
			})
			.toBe(true);
	});
});
