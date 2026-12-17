import { expect, type Locator, type Page } from "@playwright/test";
import { PRINT_PREVIEW } from "@utils/budgets";
import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";
import { exportArticleToDocx } from "@web/utils/docxExport";

const COPY_ATTACHMENTS = md`
	\`\`\`mermaid
	flowchart LR
	    C["Копировать или вырезать: в буфер -- текст и ссылки на файлы"] --> V["Вставить"]
	    V --> Q{"Файл удален после копирования?"}
	    Q -->|да| T["Взять из корзины"]
	    Q -->|нет| P{"Файл на месте?"}
	    P -->|да| F["Взять с диска"]
	    P -->|нет| H{"В каталоге есть файл с тем же содержимым?"}
	    H -->|да| M["Взять его"]
	    H -->|нет| X["Элемент не вставлен -- окно со списком файлов"]
	    T --> N["Новый файл рядом со статьей"]
	    F --> N
	    M --> N
	\`\`\`
`;

const SHORT = md`
	\`\`\`mermaid
	flowchart LR
	    A[Начало] --> B[Конец]
	\`\`\`
`;

// A flowchart is an image; one without a title is told from other images by a node's text.
const TALLER_THAN_THE_WINDOW = md`
	\`\`\`mermaid
	flowchart TD
	    A[Шаг 1] --> B[Шаг 2] --> C[Шаг 3] --> D[Шаг 4] --> E[Шаг 5] --> F[Шаг 6]
	    F --> G[Шаг 7] --> H[Шаг 8] --> I[Шаг 9] --> J[Шаг 10] --> K[Шаг 11] --> L[Шаг 12]
	\`\`\`
`;

const flowchart = (scope: Page | Locator, text: string) => scope.getByRole("img").filter({ hasText: text });

const printPreview = (page: Page) => page.getByRole("region", { name: "Print preview" });

const countOf = (svg: Locator, selector: string) =>
	svg.evaluate((root, selector) => root.querySelectorAll(selector).length, selector);

// The theme the toggle sets: a class on <html>.
const setTheme = (page: Page, theme: "light" | "dark") =>
	page.evaluate((theme) => {
		document.documentElement.classList.remove("light", "dark");
		document.documentElement.classList.add(theme);
	}, theme);

// A colour the page resolves from a theme variable, as it would paint it.
const themeColour = (page: Page, value: string) =>
	page.evaluate((value) => {
		const probe = document.createElement("div");
		probe.style.color = value;
		document.body.append(probe);
		const colour = getComputedStyle(probe).color;
		probe.remove();
		return colour;
	}, value);

// The same where the diagram is: a glass panel gives the theme's grounds its own values.
const themeColourAt = (svg: Locator, value: string) =>
	svg.evaluate((svg, value) => {
		const probe = document.createElement("div");
		probe.style.color = value;
		svg.parentElement.append(probe);
		const colour = getComputedStyle(probe).color;
		probe.remove();
		return colour;
	}, value);

// The diagram has no sheet of its own: the first colour under it is the glass window's.
const liesOnTheGlass = (svg: Locator) =>
	svg.evaluate((svg) => {
		let element = svg.parentElement;
		while (element && getComputedStyle(element).backgroundColor === "rgba(0, 0, 0, 0)")
			element = element.parentElement;
		return element?.parentElement?.dataset.testid === "modal";
	});

const cardFill = (svg: Locator) =>
	svg.evaluate(
		(root) => getComputedStyle((root.shadowRoot ?? root).querySelector('[data-flowchart-node="C"] rect')).fill,
	);

editorTest.describe("Flowchart diagram", () => {
	editorTest.afterEach(async ({ sharedPage }) => {
		await sharedPage.emulateMedia({ media: null });
		await setTheme(sharedPage, "light");
		const close = printPreview(sharedPage).getByRole("button", { name: "Close" });
		if (await close.count()) await close.click();
		await expect(printPreview(sharedPage)).toHaveCount(0);
	});

	editorTest("draws a mermaid flowchart as the Gramax flowchart", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(COPY_ATTACHMENTS);

		const svg = flowchart(sharedPage, "Вставить");
		await expect(svg).toBeVisible();
		expect(await countOf(svg, "[data-flowchart-node]")).toBe(10);
		expect(await countOf(svg, "[data-flowchart-edge]")).toBe(11);
		await expect(svg.getByText("Взять из корзины", { exact: true })).toBeVisible();
	});

	editorTest("keeps a narrow flowchart its own width", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(SHORT);

		const { drawn, laidOut } = await flowchart(sharedPage, "Конец").evaluate((svg: SVGSVGElement) => ({
			drawn: svg.getBoundingClientRect().width,
			laidOut: svg.viewBox.baseVal.width,
		}));
		expect(Math.abs(drawn - laidOut)).toBeLessThanOrEqual(1);
	});

	editorTest("paints the flowchart in the dark theme on the article", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(COPY_ATTACHMENTS);
		const svg = flowchart(sharedPage, "Вставить");
		await expect(svg).toBeVisible();
		await setTheme(sharedPage, "dark");

		expect(await cardFill(svg)).toBe(await themeColour(sharedPage, "hsl(var(--secondary-bg))"));
		expect(await svg.evaluate((root) => !!root.closest(".diagram-background"))).toBe(false);
	});

	editorTest("opens the flowchart full screen on the window's glass", async ({ editor, basePage, sharedPage }) => {
		await editor.setMarkdown(COPY_ATTACHMENTS);
		await setTheme(sharedPage, "dark");
		await flowchart(sharedPage, "Вставить").dblclick();

		const full = flowchart(basePage.modal, "Вставить");
		await expect(full.getByText("Взять с диска", { exact: true })).toBeVisible();
		expect(await cardFill(full)).toBe(await themeColourAt(full, "hsl(var(--secondary-bg))"));
		expect(await liesOnTheGlass(full)).toBe(true);
	});

	editorTest("previews a flowchart larger than in the article", async ({ editor, basePage, sharedPage }) => {
		await editor.setMarkdown(SHORT);
		const inArticle = await flowchart(sharedPage, "Начало").boundingBox();

		await flowchart(sharedPage, "Начало").dblclick();
		await expect(flowchart(basePage.modal, "Начало")).toBeVisible();

		// The window zooms in as it opens: the size settles once it is fully open.
		const inPreview = flowchart(basePage.modal, "Начало");
		await expect.poll(async () => (await inPreview.boundingBox()).width).toBeCloseTo(inArticle.width * 1.5, 0);
	});

	editorTest(
		"keeps a flowchart taller than the window no narrower in the preview",
		async ({ editor, basePage, sharedPage }) => {
			await editor.setMarkdown(TALLER_THAN_THE_WINDOW);
			const inArticle = await flowchart(sharedPage, "Шаг 12").boundingBox();
			expect(inArticle.height).toBeGreaterThan(sharedPage.viewportSize().height);

			await flowchart(sharedPage, "Шаг 12").dblclick();
			await expect(flowchart(basePage.modal, "Шаг 12")).toBeVisible();

			const inPreview = flowchart(basePage.modal, "Шаг 12");
			await expect
				.poll(async () => (await inPreview.boundingBox()).width)
				.toBeGreaterThanOrEqual(inArticle.width);
		},
	);

	editorTest("previews the flowchart in the code window", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(SHORT);
		await setTheme(sharedPage, "dark");
		await flowchart(sharedPage, "Конец").click();
		await sharedPage.getByRole("button", { name: "Edit" }).click();

		const preview = flowchart(sharedPage.getByRole("dialog"), "Конец");
		await expect(preview.getByText("Конец", { exact: true })).toBeVisible();
		expect(await liesOnTheGlass(preview)).toBe(true);
		expect(
			await preview.evaluate((svg) => getComputedStyle(svg.querySelector("[data-flowchart-node] rect")).fill),
		).toBe(await themeColourAt(preview, "hsl(var(--secondary-bg))"));

		await sharedPage.getByRole("dialog").getByText("B[Конец]").click();
		await sharedPage.keyboard.press("End");
		await sharedPage.keyboard.type(" --> C[Дальше]");
		await expect(preview.getByText("Дальше", { exact: true })).toBeVisible();
	});

	editorTest("prints the flowchart light from the dark theme", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(COPY_ATTACHMENTS);
		await expect(flowchart(sharedPage, "Вставить")).toBeVisible();
		await setTheme(sharedPage, "dark");

		await sharedPage.getByRole("button", { name: "Share", exact: true }).click();
		const exportPopover = sharedPage.getByRole("dialog");
		await exportPopover.getByRole("radio", { name: "Export", exact: true }).click();
		await exportPopover.getByRole("tab", { name: "Catalog", exact: true }).click();
		await exportPopover.getByRole("radio", { name: "PDF", exact: true }).click();
		await sharedPage.getByRole("button", { name: /^Download PDF$/ }).click();
		await expect(printPreview(sharedPage)).toBeVisible({ timeout: PRINT_PREVIEW });

		const printed = flowchart(printPreview(sharedPage), "Вставить");
		await expect(printed.getByText("Взять из корзины", { exact: true })).toBeVisible();
		// The preview is on screen; the page is printed with print media, where the dark theme does not apply.
		await sharedPage.emulateMedia({ media: "print" });
		expect(await cardFill(printed)).toBe("rgb(255, 255, 255)");
	});

	editorTest("keeps the page colours in the picture of a Word export", async ({ editor, sharedPage }) => {
		// Word lays out the chart again. The first card does not shift with the widths of earlier cards.
		await editor.setMarkdown(SHORT);
		await expect(flowchart(sharedPage, "Начало")).toBeVisible();

		const docx = await exportArticleToDocx(sharedPage);
		const [picture] = Object.keys(docx.files).filter((path) => /^word\/media\/.*\.png$/.test(path));
		const png = await docx.file(picture).async("base64");

		const { onPage, inWord, alpha } = await flowchart(sharedPage, "Начало").evaluate(
			async (svg: SVGSVGElement, png: string) => {
				const image = new Image();
				image.src = `data:image/png;base64,${png}`;
				await image.decode();
				const canvas = document.createElement("canvas");
				canvas.width = image.naturalWidth;
				canvas.height = image.naturalHeight;
				const context = canvas.getContext("2d");
				context.drawImage(image, 0, 0);
				const scale = image.naturalWidth / svg.viewBox.baseVal.width;
				const card = svg.querySelector('[data-flowchart-node="A"] rect') as SVGRectElement;
				const box = card.getBBox();
				const [red, green, blue, alpha] = context.getImageData(
					Math.round((box.x + box.width / 2) * scale),
					Math.round((box.y + 5) * scale),
					1,
					1,
				).data;
				return { onPage: getComputedStyle(card).fill, alpha, inWord: `rgb(${red}, ${green}, ${blue})` };
			},
			png,
		);

		expect(alpha).toBe(255);
		expect(inWord).toBe(onPage);
	});

	editorTest("shrinks a small flowchart with the size handle", async ({ editor, sharedPage }) => {
		// Top to bottom: a flat picture would stop at the handle's minimum height first.
		await editor.setMarkdown(SHORT.replace("flowchart LR", "flowchart TD"));

		const svg = flowchart(sharedPage, "Начало");
		await expect(svg).toBeVisible();
		await svg.click();
		const handle = sharedPage.getByTestId("component-resizer");
		await expect(handle).toBeVisible();

		const fromRightEdge = async () => {
			const box = await svg.boundingBox();
			const grip = await handle.boundingBox();
			return Math.abs(grip.x + grip.width / 2 - (box.x + box.width));
		};
		expect(await fromRightEdge()).toBeLessThan(8);

		const before = await svg.boundingBox();
		const start = await handle.boundingBox();
		await sharedPage.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
		await sharedPage.mouse.down();
		await sharedPage.mouse.move(start.x - before.width / 3, start.y + start.height / 2, { steps: 10 });
		await sharedPage.mouse.up();

		await expect.poll(async () => (await svg.boundingBox()).width).toBeLessThan(before.width * 0.8);
		expect(await fromRightEdge()).toBeLessThan(8);
	});

	editorTest("draws a subgraph as a frame with its title", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(md`
			\`\`\`mermaid
			flowchart LR
			    subgraph S [Группа]
			        A[Начало]
			    end
			    A --> B[Конец]
			\`\`\`
		`);

		const svg = flowchart(sharedPage, "Группа");
		await expect(svg.getByText("Группа", { exact: true })).toBeVisible();
		const [outer, inner] = await svg.evaluate((root) =>
			['[data-flowchart-cluster="S"] rect', '[data-flowchart-node="A"]'].map((selector) =>
				root.querySelector(selector).getBoundingClientRect(),
			),
		);
		expect(inner.x >= outer.x && inner.x + inner.width <= outer.x + outer.width).toBe(true);
	});

	editorTest("paints the author's colours in tones of the theme", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(md`
			\`\`\`mermaid
			flowchart LR
			    A[Готово] --> B[Дальше]
			    classDef auto fill:#dcfce7,stroke:#16a34a
			    class A auto
			    linkStyle 0 stroke:#6366f1
			\`\`\`
		`);
		await expect(flowchart(sharedPage, "Готово")).toBeVisible();

		for (const theme of ["light", "dark"] as const) {
			await setTheme(sharedPage, theme);
			const { fill, line } = await flowchart(sharedPage, "Готово").evaluate((svg) => ({
				fill: getComputedStyle(svg.querySelector('[data-flowchart-node="A"] rect')).fill,
				line: getComputedStyle(svg.querySelector('[data-flowchart-edge="A>B"] .gx-edge')).stroke,
			}));
			expect(fill, `card in the ${theme} theme`).toBe(
				await themeColour(sharedPage, "var(--color-highlight-green)"),
			);
			expect(line, `line in the ${theme} theme`).toBe(await themeColour(sharedPage, "var(--color-icon-purple)"));
		}
	});
});
