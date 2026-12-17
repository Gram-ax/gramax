import { expect, type Locator, type Page } from "@playwright/test";
import { setDarkTheme } from "@utils/theme";
import { editorTest } from "@web/fixtures/editor.fixture";
import type { ArticleEditorPom } from "@web/pom/editor.pom";

// Значение DiagramType.bpmn, а не имя ключа: блок диаграммы носит его в data-testid.
const BPMN = "Bpmn";

/** Both windows are glass ones named «BPMN: …»; the editor is told apart by Save, the viewer by Edit. */
const glassWindow = (page: Page, button: string): Locator =>
	page
		.getByRole("dialog", { name: /^BPMN/ })
		.filter({ has: page.getByRole("button", { name: button, exact: true }) });
const modellerWindow = (page: Page) => glassWindow(page, "Save");
const viewerWindow = (page: Page) => glassWindow(page, "Edit");

/**
 * `viewBox` считается по габаритам модели, поэтому сдвиг фигуры двигает и начало координат.
 * Ширина для этого не годится: единственную фигуру можно возить по холсту, а габарит тот же.
 */
const drawingOriginX = async (diagram: Locator): Promise<number> => {
	// biome-ignore lint/plugin: the drawing is a bare inline svg with no role to select by
	const viewBox = await diagram.locator("svg").first().getAttribute("viewBox");
	return Number(viewBox?.split(/[\s,]+/)[0]);
};

const insertBpmn = async (editor: ArticleEditorPom, page: Page): Promise<Locator> => {
	await editor.clickToolbar("semiBlocks");
	await page.getByRole("menuitemradio", { name: "BPMN" }).click();

	const diagram = page.getByTestId(BPMN);
	await expect(diagram).toBeVisible();
	// biome-ignore lint/plugin: the drawing is a bare inline svg with no role to select by
	await expect(diagram.locator("svg").first()).toBeVisible();

	return diagram;
};

const openModeller = async (page: Page): Promise<Locator> => {
	// biome-ignore lint/plugin: the block's ProseMirror node view has no role to select by
	const node = page.locator(".node-diagrams");
	await expect(node).toBeVisible();
	await node.click({ position: { x: 5, y: 5 } });

	// biome-ignore lint/plugin: the block toolbar carries a custom role that getByRole does not accept
	const blockActions = page.locator('[role="article-inline-toolbar"]');
	await expect(blockActions).toBeVisible();
	await blockActions.getByTestId("edit-diagram").click();

	const modeller = modellerWindow(page);
	await expect(modeller).toBeVisible();
	// Палитра — признак того, что доехал не только моделер, но и его css.
	// biome-ignore lint/plugin: bpmn-js renders its palette with no role to select by
	await expect(modeller.locator(".djs-palette")).toBeVisible();

	return modeller;
};

const closeModeller = (page: Page) => modellerWindow(page).getByRole("button", { name: "Close", exact: true }).click();

const dragStartEvent = async (page: Page, modeller: Locator, dx: number) => {
	// biome-ignore lint/plugin: bpmn-js shapes are svg groups with no accessible name to select by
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
	editorTest(
		"the source is a file next to the article, and the modeller opens in a glass window with the bpmn-js watermark",
		async ({ editor, sharedPage }) => {
			await editorTest.step("the source is a file next to the article, not text inside it", async () => {
				await insertBpmn(editor, sharedPage);
				await editor.assertMarkdownContains(/\.bpmn/);
			});

			const modeller = await editorTest.step(
				"the modeller opens in a glass window named by the kind and the file",
				async () => {
					const opened = await openModeller(sharedPage);
					await expect.soft(opened).toHaveAccessibleName(/^BPMN: .*\.bpmn$/);
					return opened;
				},
			);

			await editorTest.step("the watermark the bpmn-js licence asks for stays visible", async () => {
				// Лицензия bpmn-js требует, чтобы знак bpmn.io был виден и не перекрыт. Убрать его нельзя.
				// Имя ссылки — её title: внутри только svg-логотип.
				const watermark = modeller.getByRole("link", { name: "Powered by bpmn.io" });
				await expect.soft(watermark).toBeVisible();
				await expect.soft(watermark).toHaveAttribute("href", "http://bpmn.io");
			});
		},
	);

	editorTest("the modeller draws light lines on the dense dark glass", async ({ editor, sharedPage }) => {
		const channels = (color: string) => color.match(/[\d.]+/g).map(Number);

		await setDarkTheme(sharedPage, true);
		await insertBpmn(editor, sharedPage);
		const modeller = await openModeller(sharedPage);
		// biome-ignore lint/plugin: bpmn-js draws it with no accessible name
		const stroke = modeller.locator('[data-element-id="StartEvent_1"] .djs-visual > circle').first();
		// biome-ignore lint/plugin: bpmn-js draws it with no accessible name
		const palette = modeller.locator(".djs-palette");
		// biome-ignore lint/plugin: the glass sheet has no accessible name of its own
		const sheet = modeller.locator(".backdrop-glass-regular");

		const [strokeRed] = channels(await stroke.evaluate((el) => getComputedStyle(el).stroke));
		const [paletteOwnRed, , , paletteAlpha = 1] = channels(
			await palette.evaluate((el) => getComputedStyle(el).backgroundColor),
		);
		const [sheetRed, , , sheetAlpha] = channels(await sheet.evaluate((el) => getComputedStyle(el).backgroundColor));
		// The palette is a translucent plate of the glass: what shows is its colour over the sheet's.
		const paletteRed = paletteAlpha * paletteOwnRed + (1 - paletteAlpha) * sheetRed;

		// The theme button is out of reach under the window, and the page is shared with the next tests.
		await closeModeller(sharedPage);
		await setDarkTheme(sharedPage, false);

		expect(strokeRed).toBeGreaterThan(180);
		expect(paletteRed).toBeLessThan(60);
		expect(sheetRed).toBeLessThan(60);
		expect(sheetAlpha).toBeGreaterThanOrEqual(0.9);
	});

	editorTest("a task's name is typed in light text on the dark glass", async ({ editor, sharedPage }) => {
		await setDarkTheme(sharedPage, true);
		await insertBpmn(editor, sharedPage);
		const modeller = await openModeller(sharedPage);
		// biome-ignore lint/plugin: bpmn-js renders its palette with no role to select by
		await modeller.locator(".djs-palette .entry.bpmn-icon-task").click();
		// biome-ignore lint/plugin: the bpmn-js canvas has no role to select by
		const canvas = await modeller.locator(".djs-container").boundingBox();
		// Away from the start event in the middle; diagram-js places a new shape only after the pointer moves.
		const x = canvas.x + canvas.width * 0.7;
		const y = canvas.y + canvas.height * 0.65;
		await sharedPage.mouse.move(x - 40, y - 40);
		await sharedPage.mouse.move(x, y, { steps: 10 });
		await sharedPage.mouse.down();
		await sharedPage.mouse.up();
		// A new task opens its name for typing; the box is transparent over the task's dark fill.
		// biome-ignore lint/plugin: bpmn-js edits a label in a bare contenteditable with no role to select by
		const labelInput = modeller.locator(".djs-direct-editing-content");
		await expect(labelInput).toBeVisible();
		await labelInput.pressSequentially("Check the request");
		const [textRed] = (await labelInput.evaluate((el) => getComputedStyle(el).color)).match(/[\d.]+/g).map(Number);

		await sharedPage.keyboard.press("Escape");
		// The theme button is out of reach under the window, and the page is shared with the next tests.
		await closeModeller(sharedPage);
		await sharedPage.getByRole("button", { name: "Don't save" }).click();
		await expect(modellerWindow(sharedPage)).toBeHidden();
		await setDarkTheme(sharedPage, false);

		expect(textRed).toBeGreaterThan(180);
	});

	editorTest("escape cancels the label being typed and leaves the editor open", async ({ editor, sharedPage }) => {
		await insertBpmn(editor, sharedPage);
		const modeller = await openModeller(sharedPage);

		// Проверяем не только «не закрылось»: без ввода подписи это было бы верно всегда.
		// biome-ignore lint/plugin: bpmn-js shapes are svg groups with no accessible name to select by
		await modeller.locator('[data-element-id="StartEvent_1"]').first().dblclick();
		// biome-ignore lint/plugin: bpmn-js edits a label in a bare contenteditable with no role to select by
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

		await closeModeller(sharedPage);
		await expect(modeller).not.toBeVisible();

		await expect.poll(openedByEditor, { message: "редактор убрал свою запись из истории" }).toBe(false);
	});

	editorTest("leaving with an unsaved change asks first", async ({ editor, sharedPage }) => {
		await insertBpmn(editor, sharedPage);
		const modeller = await openModeller(sharedPage);
		await dragStartEvent(sharedPage, modeller, 200);

		await closeModeller(sharedPage);

		await expect(sharedPage.getByText("Save changes?")).toBeVisible();
		// The question hides everything under it from the accessibility tree, the editor included.
		await expect(sharedPage.getByRole("dialog", { name: /^BPMN/, includeHidden: true })).toBeVisible();
	});

	editorTest("what the modeller saved is what the article draws", async ({ editor, sharedPage }) => {
		const diagram = await insertBpmn(editor, sharedPage);
		const originBefore = await drawingOriginX(diagram);

		const modeller = await openModeller(sharedPage);
		await dragStartEvent(sharedPage, modeller, 200);
		await sharedPage.getByRole("button", { name: "Save", exact: true }).click();

		await expect
			.poll(() => drawingOriginX(diagram), { message: "статья перерисовалась по сохранённому файлу" })
			.toBeGreaterThan(originBefore);
		await closeModeller(sharedPage);
		await expect(modeller).not.toBeVisible();
	});

	editorTest("a double click shows the drawing, it does not start editing it", async ({ editor, sharedPage }) => {
		const diagram = await insertBpmn(editor, sharedPage);

		// biome-ignore lint/plugin: the drawing is a bare inline svg with no role to select by
		await diagram.locator("svg").first().dblclick();

		await expect(viewerWindow(sharedPage)).toBeVisible();
		await expect(modellerWindow(sharedPage)).not.toBeVisible();
	});
});
