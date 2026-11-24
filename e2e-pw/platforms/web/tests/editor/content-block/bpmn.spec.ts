import { expect, type Locator, type Page } from "@playwright/test";
import { editorTest } from "@web/fixtures/editor.fixture";
import type { ArticleEditorPom } from "@web/pom/editor.pom";

const DIAGRAM = '[data-qa="qa-diagram-data"]';
// Значение DiagramType.bpmn, а не имя ключа.
const BPMN = "Bpmn";
const MODELLER = '[data-qa="qa-bpmn-editor"]';
const LIGHTBOX = '[data-qa="qa-lightbox"]';

/**
 * `viewBox` считается по габаритам модели, поэтому сдвиг фигуры двигает и начало координат.
 * Ширина для этого не годится: единственную фигуру можно возить по холсту, а габарит тот же.
 */
const drawingOriginX = async (diagram: Locator): Promise<number> => {
	const viewBox = await diagram.locator("svg").first().getAttribute("viewBox");
	return Number(viewBox?.split(/[\s,]+/)[0]);
};

const insertBpmn = async (editor: ArticleEditorPom, page: Page): Promise<Locator> => {
	await editor.clickToolbar("semiBlocks");
	await page
		.getByRole("menuitemradio")
		.filter({ has: page.locator(`[data-qa="qa-edit-menu-${BPMN}"]`) })
		.click();

	const diagram = page.locator(DIAGRAM);
	await expect(diagram).toBeVisible();
	await expect(diagram.locator("svg").first()).toBeVisible();

	return diagram;
};

const openModeller = async (page: Page): Promise<Locator> => {
	const node = page.locator(".node-diagrams");
	await expect(node).toBeVisible();
	await node.click({ position: { x: 5, y: 5 } });

	const blockActions = page.locator('[role="article-inline-toolbar"]');
	await expect(blockActions).toBeVisible();
	await blockActions.getByTestId("edit-diagram").click();

	const modeller = page.locator(MODELLER);
	await expect(modeller).toBeVisible();
	// Палитра — признак того, что доехал не только моделер, но и его css.
	await expect(modeller.locator(".djs-palette")).toBeVisible();

	return modeller;
};

const dragStartEvent = async (page: Page, modeller: Locator, dx: number) => {
	const shape = modeller.locator('[data-element-id="StartEvent_1"]').first();
	const box = await shape.boundingBox();
	const x = box.x + box.width / 2;
	const y = box.y + box.height / 2;

	await page.mouse.move(x, y);
	await page.mouse.down();
	// diagram-js считает перетаскиванием только движение с порогом: один прыжок он проигнорирует.
	await page.mouse.move(x + dx, y, { steps: 10 });
	await page.mouse.up();
};

editorTest.describe("BPMN diagram", () => {
	editorTest("the source is a file next to the article, not text inside it", async ({ editor, sharedPage }) => {
		await insertBpmn(editor, sharedPage);

		await editor.assertMarkdownContains(/\.bpmn/);
	});

	editorTest(
		"the modeller takes the whole screen, with no dialog around it",
		async ({ editor, basePage, sharedPage }) => {
			await insertBpmn(editor, sharedPage);
			const modeller = await openModeller(sharedPage);

			await expect(basePage.modal).not.toBeVisible();
			await expect(modeller.getByText("BPMN diagram")).toBeVisible();
			await expect(modeller.getByText(/\.bpmn$/)).toBeVisible();
		},
	);

	editorTest("the watermark the bpmn-js licence asks for stays visible", async ({ editor, sharedPage }) => {
		await insertBpmn(editor, sharedPage);
		const modeller = await openModeller(sharedPage);

		// Лицензия bpmn-js требует, чтобы знак bpmn.io был виден и не перекрыт. Убрать его нельзя.
		const watermark = modeller.locator("a.bjs-powered-by");
		await expect(watermark).toBeVisible();
		await expect(watermark).toHaveAttribute("href", "http://bpmn.io");
	});

	editorTest("escape cancels the label being typed and leaves the editor open", async ({ editor, sharedPage }) => {
		await insertBpmn(editor, sharedPage);
		const modeller = await openModeller(sharedPage);

		// Проверяем не только «не закрылось»: без ввода подписи это было бы верно всегда.
		await modeller.locator('[data-element-id="StartEvent_1"]').first().dblclick();
		const labelInput = modeller.locator(".djs-direct-editing-content");
		await expect(labelInput).toBeVisible();
		await labelInput.pressSequentially("Отменённая подпись");

		await sharedPage.keyboard.press("Escape");

		await expect(labelInput).toBeHidden();
		await expect(modeller).toBeVisible();
		await expect(modeller).not.toContainText("Отменённая подпись");
	});

	editorTest("closing the editor leaves no extra step in browser history", async ({ editor, sharedPage }) => {
		await insertBpmn(editor, sharedPage);
		// Адрес своей записи тот же, что у статьи, поэтому смотрим на метку, а не на url.
		const openedByEditor = () =>
			sharedPage.evaluate(() => !!(window.history.state as { modalHistoryEntry?: boolean })?.modalHistoryEntry);

		const modeller = await openModeller(sharedPage);
		expect(await openedByEditor()).toBe(true);

		await modeller.getByRole("button", { name: "Exit", exact: true }).click();
		await expect(modeller).not.toBeVisible();

		await expect.poll(openedByEditor, { message: "редактор убрал свою запись из истории" }).toBe(false);
	});

	editorTest("leaving with an unsaved change asks first", async ({ editor, sharedPage }) => {
		await insertBpmn(editor, sharedPage);
		const modeller = await openModeller(sharedPage);
		await dragStartEvent(sharedPage, modeller, 200);

		await modeller.getByRole("button", { name: "Exit", exact: true }).click();

		await expect(sharedPage.getByText("Save changes?")).toBeVisible();
		await expect(modeller).toBeVisible();
	});

	editorTest("what the modeller saved is what the article draws", async ({ editor, sharedPage }) => {
		const diagram = await insertBpmn(editor, sharedPage);
		const originBefore = await drawingOriginX(diagram);

		const modeller = await openModeller(sharedPage);
		await dragStartEvent(sharedPage, modeller, 200);
		await modeller.getByRole("button", { name: "Save and exit" }).click();

		await expect(modeller).not.toBeVisible();
		await expect
			.poll(() => drawingOriginX(diagram), { message: "статья перерисовалась по сохранённому файлу" })
			.toBeGreaterThan(originBefore);
	});

	editorTest("a double click shows the drawing, it does not start editing it", async ({ editor, sharedPage }) => {
		const diagram = await insertBpmn(editor, sharedPage);

		await diagram.locator("svg").first().dblclick();

		await expect(sharedPage.locator(LIGHTBOX)).toBeVisible();
		await expect(sharedPage.locator(MODELLER)).not.toBeVisible();
	});
});
