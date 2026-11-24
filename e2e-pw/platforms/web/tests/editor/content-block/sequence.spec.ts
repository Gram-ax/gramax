import { expect, type Locator, type Page } from "@playwright/test";
import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";
import { exportArticleToDocx } from "@web/utils/docxExport";

const SAVE_TITLE = "Сохранение статьи";
const WIDE_TITLE = "Заказ через 8 сервисов";

const SAVE_FLOW = md`
	\`\`\`mermaid
	sequenceDiagram
	    title ${SAVE_TITLE}
	    autonumber
	    actor U as Автор
	    participant E as Редактор
	    box Сервер Gramax
	    participant S as Бэкенд
	    participant G as GitLab
	    end
	    U->>E: Сохранить статью
	    activate E
	    E->>S: POST /article/save
	    activate S
	    S->>S: Проверить права
	    alt Есть права
	        S->>G: git push
	        G-->>S: 200 OK
	        S-->>E: Сохранено
	    else Нет прав
	        S-->>E: 403 Нет доступа
	    end
	    deactivate S
	    Note over E,S: При обрыве связи редактор повторяет запрос
	    loop Каждые 30 с
	        E-)S: Синхронизация
	    end
	    E-->>U: Готово
	    deactivate E
	\`\`\`
`;

const WIDE = md`
	\`\`\`mermaid
	sequenceDiagram
	    title ${WIDE_TITLE}
	    participant B as Браузер
	    participant N as Nginx
	    participant A as API Gateway
	    participant U as Auth Service
	    participant O as Order Service
	    participant P as Payment Service
	    participant Q as Kafka
	    participant D as PostgreSQL
	    B->>N: POST /api/orders
	    N->>A: proxy_pass
	    A->>U: Проверить токен
	    O->>D: INSERT INTO orders
	    O->>P: Списать оплату
	    O->>Q: order.created
	    O-->>B: 201 Created
	\`\`\`
`;

const NESTED_TITLE = "Вложенная активация";
const NESTED = md`
	\`\`\`mermaid
	sequenceDiagram
	    title ${NESTED_TITLE}
	    participant A as Alice
	    participant J as John
	    A->>+J: Hello John, how are you?
	    A->>+J: John, can you hear me?
	    J-->>-A: Hi Alice, I can hear you!
	    J-->>-A: I feel great!
	\`\`\`
`;

const sequence = (scope: Page | Locator, title = SAVE_TITLE) => scope.getByRole("img", { name: title });

// The opacity of the part of the drawing a text belongs to: a participant, a message, a note.
const opacityOf = (svg: Locator, text: string) =>
	svg
		.getByText(text, { exact: true })
		.first()
		.evaluate((element) => getComputedStyle(element.closest("[data-seq-part]")).opacity);

editorTest.describe("Sequence diagram", () => {
	editorTest(
		"brightens the exchange of the participant or the message under the pointer or clicked, and the frames round it",
		async ({ editor, sharedPage }) => {
			await editor.setMarkdown(SAVE_FLOW);
			const svg = sequence(sharedPage);
			const gitlab = svg.getByText("GitLab", { exact: true });

			await editorTest.step(
				"keeps the exchange of the participant under the pointer bright, and the frames round it",
				async () => {
					await gitlab.hover();
					await expect.poll(() => opacityOf(svg, "git push")).toBe("1");
					await expect.poll(() => opacityOf(svg, "Сохранить статью")).toBe("0.25");
					await expect.poll(() => opacityOf(svg, "Есть права")).toBe("1");
					await expect.poll(() => opacityOf(svg, "Каждые 30 с")).toBe("0.25");

					await sharedPage.mouse.move(0, 0);
					await expect.poll(() => opacityOf(svg, "Сохранить статью")).toBe("1");
				},
			);

			await editorTest.step("keeps a clicked participant bright after the pointer leaves", async () => {
				await gitlab.click();
				await sharedPage.mouse.move(0, 0);
				await expect.poll(() => opacityOf(svg, "git push")).toBe("1");
				await expect.poll(() => opacityOf(svg, "Сохранить статью")).toBe("0.25");

				await gitlab.click();
				await sharedPage.mouse.move(0, 0);
				await expect.poll(() => opacityOf(svg, "Сохранить статью")).toBe("1");
			});

			await editorTest.step(
				"lets go of a clicked participant on Escape, the block's toolbar open or not",
				async () => {
					await gitlab.click();
					await sharedPage.mouse.move(0, 0);
					await expect(sharedPage.getByTestId("edit-diagram")).toBeVisible();
					await expect.poll(() => opacityOf(svg, "Сохранить статью")).toBe("0.25");

					await sharedPage.keyboard.press("Escape");
					await expect.poll(() => opacityOf(svg, "Сохранить статью")).toBe("1");
				},
			);

			await editorTest.step(
				"shows both ends of the message under the pointer and the frames round it",
				async () => {
					await svg.getByText("git push", { exact: true }).hover();
					await expect.poll(() => opacityOf(svg, "GitLab")).toBe("1");
					await expect.poll(() => opacityOf(svg, "Редактор")).toBe("0.25");
					await expect.poll(() => opacityOf(svg, "Есть права")).toBe("1");
					await expect.poll(() => opacityOf(svg, "Каждые 30 с")).toBe("0.25");
				},
			);
		},
	);

	editorTest("scrolls a diagram wider than the article instead of shrinking it", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(WIDE);

		const svg = sequence(sharedPage, WIDE_TITLE);
		await expect(svg).toBeVisible();
		// The scroller is the wide-table wrapper the diagram sits in.
		const scrollTo = (end: "start" | "end") =>
			svg.evaluate((element: SVGSVGElement, to) => {
				const scroller = element.closest(".scrollableContent");
				scroller.scrollTo({ left: to === "end" ? scroller.scrollWidth : 0 });
			}, end);
		const size = await svg.evaluate((element: SVGSVGElement) => {
			const scroller = element.closest(".scrollableContent");
			return {
				scroll: scroller.scrollWidth,
				client: scroller.clientWidth,
				svg: element.getBoundingClientRect().width,
				viewBox: element.viewBox.baseVal.width,
			};
		});
		expect(size.scroll).toBeGreaterThan(size.client);
		expect(size.svg).toBe(size.viewBox);

		await scrollTo("end");
		await expect(svg.getByText("PostgreSQL", { exact: true })).toBeInViewport();
		await scrollTo("start");
		await expect(svg.getByText("Браузер", { exact: true })).toBeInViewport();
	});

	for (const side of ["left", "right"]) {
		editorTest(`aligned ${side}, keeps a wide diagram inside the column`, async ({ editor, sharedPage }) => {
			await editor.setMarkdown(
				`Абзац над схемой.\n\n${WIDE.replace("```mermaid", `\`\`\`mermaid {float=${side}}`)}\n\nТекст рядом со схемой.`,
			);

			const svg = sequence(sharedPage, WIDE_TITLE);
			await expect(svg).toBeVisible();
			const { column, box } = await svg.evaluate((element: SVGSVGElement) => ({
				column: element.closest(".ProseMirror").getBoundingClientRect().toJSON(),
				box: element.getBoundingClientRect().toJSON(),
			}));
			expect(box.left).toBeGreaterThanOrEqual(column.left - 1);
			expect(box.right).toBeLessThanOrEqual(column.right + 1);
		});
	}

	for (const side of ["left", "right"]) {
		editorTest(`aligned ${side}, stays in the column when stretched again`, async ({ editor, sharedPage }) => {
			await editor.setMarkdown(
				`Абзац над схемой.\n\n${SAVE_FLOW.replace("```mermaid", `\`\`\`mermaid {float=${side}}`)}\n\nТекст рядом со схемой.`,
			);

			const svg = sequence(sharedPage);
			await expect(svg).toBeVisible();
			await svg.click();
			const handle = sharedPage.getByTestId("component-resizer");
			await expect(handle).toBeVisible();

			const stretch = async () => {
				const grip = await handle.boundingBox();
				await sharedPage.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
				await sharedPage.mouse.down();
				await sharedPage.mouse.move(grip.x + 600, grip.y + grip.height / 2, { steps: 10 });
				await sharedPage.mouse.up();
			};
			const measure = () =>
				handle.evaluate((element: HTMLElement) => ({
					column: element.closest(".ProseMirror").getBoundingClientRect().toJSON(),
					box: element.parentElement.getBoundingClientRect().toJSON(),
				}));

			await stretch();
			await stretch();

			const { column, box } = await measure();
			expect(box.left).toBeGreaterThanOrEqual(column.left - 1);
			expect(box.right).toBeLessThanOrEqual(column.right + 1);
		});
	}

	editorTest(
		"previews a wide diagram in the code window from its first participant",
		async ({ editor, sharedPage }) => {
			await editor.setMarkdown(`Абзац над схемой.\n\n${WIDE}`);
			await sequence(sharedPage, WIDE_TITLE).click();
			await sharedPage.getByRole("button", { name: "Edit" }).click();

			const first = sequence(sharedPage.getByRole("dialog"), WIDE_TITLE).getByText("Браузер", { exact: true });
			await expect(first).toBeAttached();
			// Scrolled all the way to the start, the first participant is inside every box that clips it.
			const hiddenOnTheLeft = await first.evaluate((text) => {
				let clip = Number.NEGATIVE_INFINITY;
				for (let element = text.parentElement; element; element = element.parentElement) {
					element.scrollLeft = 0;
					if (getComputedStyle(element).overflowX !== "visible")
						clip = Math.max(clip, element.getBoundingClientRect().left);
				}
				return clip - text.getBoundingClientRect().left;
			});
			expect(hiddenOnTheLeft).toBeLessThanOrEqual(0);
		},
	);

	editorTest("outlines the whole of a commented wide diagram", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(`Абзац над схемой.\n\n${WIDE}`);

		const svg = sequence(sharedPage, WIDE_TITLE);
		await svg.click();
		await sharedPage.getByRole("button", { name: "Leave a comment", exact: true }).click();
		await sharedPage.getByRole("textbox", { name: "Leave a comment" }).first().click();
		await sharedPage.keyboard.type("Замечание");
		await sharedPage.keyboard.press("ControlOrMeta+Enter");
		await expect(sharedPage.getByRole("textbox", { name: "Leave a comment" }).first()).toBeHidden();
		await sharedPage.getByText("Абзац над схемой.", { exact: true }).click();

		// The outlined box against the part of the diagram on screen: the scroller it sits in.
		const measure = () =>
			svg.evaluate((element: SVGSVGElement) => {
				const shown = element.closest(".scrollableContent").getBoundingClientRect();
				const outlined = [...element.closest("[data-qa='qa-diagram-data']").querySelectorAll("*")].find(
					(node) => getComputedStyle(node).outlineStyle === "solid",
				);
				const box = outlined?.getBoundingClientRect();
				return box ? Math.max(box.left - shown.left, shown.right - box.right) : Number.POSITIVE_INFINITY;
			});
		await expect.poll(measure).toBeLessThan(2);
	});

	editorTest("scales the diagram to the width saved with the size handle", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(SAVE_FLOW.replace("```mermaid", "```mermaid {scale=320px}"));

		const svg = sequence(sharedPage);
		await expect(svg).toBeVisible();
		expect((await svg.boundingBox()).width).toBeCloseTo(320, 0);
	});

	editorTest("follows the size handle when it is dragged", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(SAVE_FLOW);

		const svg = sequence(sharedPage);
		await expect(svg).toBeVisible();
		await svg.click();
		const handle = sharedPage.getByTestId("component-resizer");
		await expect(handle).toBeVisible();

		const onRightEdge = async () => {
			const box = await svg.boundingBox();
			const grip = await handle.boundingBox();
			return Math.abs(grip.x + grip.width / 2 - (box.x + box.width));
		};
		expect(await onRightEdge()).toBeLessThan(8);

		const start = await handle.boundingBox();
		const before = await svg.boundingBox();
		// Narrower than the column, it is drawn at its own size, not stretched to the column.
		expect(before.width).toBeCloseTo(
			await svg.evaluate((element: SVGSVGElement) => element.viewBox.baseVal.width),
			0,
		);
		await sharedPage.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
		await sharedPage.mouse.down();
		await sharedPage.mouse.move(start.x - 120, start.y + start.height / 2, { steps: 10 });
		// The picture shrinks while the handle moves, not only when it is let go.
		expect((await svg.boundingBox()).width).toBeLessThan(before.width - 60);
		await sharedPage.mouse.up();

		await expect.poll(async () => (await svg.boundingBox()).width).toBeLessThan(before.width - 60);
		expect(await onRightEdge()).toBeLessThan(8);
		await editor.assertMarkdownContains("```mermaid {scale=");
	});

	editorTest("leaves a queue participant to mermaid", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(md`
			\`\`\`mermaid
			sequenceDiagram
			    title Очередь
			    participant A as Сервис
			    participant Kafka@{ "type": "queue" }
			    A->>Kafka: order.created
			\`\`\`
		`);

		await expect(sharedPage.getByText("order.created", { exact: true })).toBeVisible();
		await expect(sequence(sharedPage, "Очередь")).toHaveCount(0);
	});

	editorTest("opens the diagram full screen on double click", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(SAVE_FLOW);
		await sequence(sharedPage).dblclick();

		await expect(sequence(sharedPage)).toHaveCount(2);
		await expect(sequence(sharedPage).last().getByText("GitLab", { exact: true })).toBeVisible();
	});

	editorTest(
		"previews a small diagram half as large again, not over the whole window",
		async ({ editor, sharedPage }) => {
			await editor.setMarkdown(NESTED);
			const inArticle = await sequence(sharedPage, NESTED_TITLE).boundingBox();

			await sequence(sharedPage, NESTED_TITLE).dblclick();
			await expect(sequence(sharedPage, NESTED_TITLE)).toHaveCount(2);

			const inPreview = sequence(sharedPage, NESTED_TITLE).last();
			await expect.poll(async () => (await inPreview.boundingBox()).width).toBeCloseTo(inArticle.width * 1.5, 0);
			await expect(inPreview).toBeInViewport({ ratio: 1 });
		},
	);

	editorTest("closes the preview of a selected diagram on Escape", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(NESTED);
		await sequence(sharedPage, NESTED_TITLE).dblclick();
		await expect(sequence(sharedPage, NESTED_TITLE)).toHaveCount(2);

		await sharedPage.keyboard.press("Escape");
		await expect(sequence(sharedPage, NESTED_TITLE)).toHaveCount(1);
	});

	editorTest("fits a diagram wider than the window in the preview whole", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(WIDE);
		await sequence(sharedPage, WIDE_TITLE).dblclick();
		await expect(sequence(sharedPage, WIDE_TITLE)).toHaveCount(2);

		await expect(sequence(sharedPage, WIDE_TITLE).last()).toBeInViewport({ ratio: 1 });
	});

	editorTest("keeps a nested activation apart from the one under it", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(NESTED);
		// biome-ignore lint/plugin: an activation is a bare svg rect with no role or text to select by
		const activations = sequence(sharedPage, NESTED_TITLE).locator(".gx-sequence-activation");
		await expect(activations).toHaveCount(2);

		// A nested activation stands further right. Where the two overlap, it is the one the pointer meets.
		const nested = await activations.evaluateAll((bars) => {
			const [bar] = bars.sort((a, b) => b.getBoundingClientRect().x - a.getBoundingClientRect().x);
			const { x, y, height } = bar.getBoundingClientRect();
			return {
				isOnTop: document.elementFromPoint(x + 2, y + height / 2) === bar,
				stroke: getComputedStyle(bar).stroke,
			};
		});
		expect(nested.isOnTop).toBe(true);
		expect(nested.stroke).not.toBe("none");
	});

	editorTest("rounds the frame of the selected diagram", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(NESTED);
		await sequence(sharedPage, NESTED_TITLE).click();
		await expect(sharedPage.getByTestId("edit-diagram")).toBeVisible();

		// biome-ignore lint/plugin: the frame is drawn on a plain wrapper with no role to select by
		const frame = sharedPage.locator('.ProseMirror-selectednode [data-focusable="true"]').first();
		await expect(frame).toHaveCSS("outline-style", "solid");
		await expect(frame).not.toHaveCSS("border-radius", "0px");
	});

	editorTest("previews the diagram in the code window", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(SAVE_FLOW);
		await sequence(sharedPage).click();
		await sharedPage.getByRole("button", { name: "Edit" }).click();

		const preview = sequence(sharedPage.getByRole("dialog"));
		await expect(preview.getByText("Готово", { exact: true })).toBeVisible();

		await sharedPage.getByRole("dialog").getByText(`title ${SAVE_TITLE}`).click();
		await sharedPage.keyboard.press("End");
		await sharedPage.keyboard.type(" 2");
		await expect(sequence(sharedPage.getByRole("dialog"), `${SAVE_TITLE} 2`)).toBeVisible();
	});

	editorTest("keeps the page colours in the picture of a Word export", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(SAVE_FLOW);
		await expect(sequence(sharedPage)).toBeVisible();

		await sharedPage.getByTestId("article-actions").click();
		await sharedPage.getByRole("menuitem", { name: /Export/i }).click();
		const docx = await exportArticleToDocx(sharedPage);
		const [picture] = Object.keys(docx.files).filter((path) => /^word\/media\/.*\.png$/.test(path));
		const png = await docx.file(picture).async("base64");

		// The picture is the one Word gets, rasterised where the page's theme variables do not reach.
		const colours = await sequence(sharedPage).evaluate(async (svg: SVGSVGElement, png: string) => {
			const image = new Image();
			image.src = `data:image/png;base64,${png}`;
			await image.decode();
			const canvas = document.createElement("canvas");
			canvas.width = image.naturalWidth;
			canvas.height = image.naturalHeight;
			const context = canvas.getContext("2d");
			context.drawImage(image, 0, 0);
			const scale = image.naturalWidth / svg.viewBox.baseVal.width;
			// The page may report a mixed colour as `color(srgb …)`; one pixel painted with it reads back as rgb.
			const swatch = document.createElement("canvas").getContext("2d");
			const asRgb = (color: string) => {
				swatch.fillStyle = color;
				swatch.fillRect(0, 0, 1, 1);
				const [r, g, b] = swatch.getImageData(0, 0, 1, 1).data;
				return `rgb(${r}, ${g}, ${b})`;
			};
			const shift = svg.querySelector("g[transform]").transform.baseVal.consolidate().matrix.e;

			return ["gx-sequence-activation", "gx-note"].map((className) => {
				const shape = svg.getElementsByClassName(className)[0] as SVGRectElement;
				const box = shape.getBBox();
				const [red, green, blue] = context.getImageData(
					Math.round((box.x + shift + box.width / 2) * scale),
					Math.round((box.y + 4) * scale),
					1,
					1,
				).data;
				return {
					className,
					onPage: asRgb(getComputedStyle(shape).fill),
					inWord: `rgb(${red}, ${green}, ${blue})`,
				};
			});
		}, png);

		for (const { className, onPage, inWord } of colours) expect(inWord, `${className} in Word`).toBe(onPage);
	});
});
