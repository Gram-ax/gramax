import { expect, type Locator, type Page } from "@playwright/test";
import { PRINT_PREVIEW } from "@utils/budgets";
import { editorTest } from "@web/fixtures/editor.fixture";

const MOCKUP = "UI mockup";
const WIDE = `\`\`\`salt\n{+\n  ${Array.from({ length: 12 }, (_, k) => `[Кнопка номер ${k + 1}]`).join(" | ")}\n}\n\`\`\``;

// A PlantUML activity diagram whose steps are Salt screens: what agents write for a flow of screens.
const FLOW = [
	"```plantuml",
	"@startuml",
	":{{\nsalt\n{+\n  <b>Экспорт в PDF\n  [Отмена] | [<b>Экспортировать]\n}\n}};",
	"-> Начать экспорт;",
	"repeat",
	":{{\nsalt\n{+\n  <b>Сборка\n  Собираем статьи\n}\n}};",
	"if (Собралось?) then (да)",
	":{{\nsalt\n{+\n  <b>Файл готов\n}\n}};",
	"stop",
	"else (ошибка)",
	":{{\nsalt\n{+\n  <b>Не удалось\n  [Повторить]\n}\n}};",
	"endif",
	"repeat while (Повторить)",
	"@enduml",
	"```",
].join("\n");

// Three wide screens side by side: wider than a page.
const WIDE_FLOW = [
	"```plantuml",
	"@startuml",
	":{{\nsalt\n{+ <b>Оплата }\n}};",
	"switch (Чем?)",
	...["картой", "счётом", "наличными"].map(
		(way) => `case (${way})\n:{{\nsalt\n{+ [Первая кнопка] | [Вторая кнопка] | [Третья ${way}] }\n}};`,
	),
	"endswitch",
	"@enduml",
	"```",
].join("\n");

const right = (box: { x: number; width: number }) => box.x + box.width;
// The transform sits on the mockup inside its canvas, the box `useSaltFit` scales; it has no role of its own.
const scaleOf = (mockup: Locator) =>
	mockup.evaluate((canvas) => getComputedStyle(canvas.querySelector(".salt")).transform);
const printPreview = (page: Page) => page.getByRole("region", { name: "Print preview" });
// A flow's cards, lines and forks are drawn, not read: they have no role or text of their own. Each is measured
// from the text it carries or stands next to.
type Box = { x: number; y: number; width: number; height: number };
const cardOf = (text: Locator) =>
	text.evaluate((node) => node.closest(".salt").firstElementChild.getBoundingClientRect().toJSON() as Box);
const middleX = (box: Box) => box.x + box.width / 2;
const middleY = (box: Box) => box.y + box.height / 2;

editorTest.describe("UI mockup", () => {
	editorTest("is inserted from the menu as a salt block", async ({ editor, sharedPage }) => {
		await editor.clickToolbar("semiBlocks");
		await sharedPage.getByRole("menuitemradio", { name: MOCKUP }).click();

		const mockup = sharedPage.getByRole("figure", { name: MOCKUP });
		await expect(mockup).toBeVisible();
		await expect(mockup.getByText("Сохранить")).toBeVisible();
		await editor.assertMarkdownContains("```salt\n{+\n  <b>Новое окно");
	});

	editorTest("a code block becomes a mockup when Salt is picked as its language", async ({ editor, sharedPage }) => {
		await editor.setMarkdown("```\n{+\n  [Отмена] | [<b>Сохранить]\n}\n```");
		await sharedPage.getByText("[Отмена]").click();
		await sharedPage.getByRole("button", { name: "Language" }).click();
		await sharedPage.getByRole("menuitem", { name: "Salt", exact: true }).click();

		const mockup = sharedPage.getByRole("figure", { name: MOCKUP });
		await expect(mockup.getByText("Сохранить")).toBeVisible();
		await editor.assertMarkdownContains("```salt\n{+\n  [Отмена]");
	});

	editorTest("is edited in the diagram window with a live preview", async ({ editor, basePage, sharedPage }) => {
		await editor.setMarkdown("```salt\n{+\n  [Отмена] | [<b>Сохранить]\n}\n```");
		const mockup = sharedPage.getByRole("figure", { name: MOCKUP });
		await expect(mockup.getByText("Отмена")).toBeVisible();

		await mockup.dblclick();
		await expect(basePage.modal).toBeVisible();

		const code = basePage.modal.getByRole("code");
		await expect(code).toBeVisible();
		await code.click();
		const input = code.getByRole("textbox");
		await input.press("ControlOrMeta+End");
		await input.pressSequentially("\n[Опубликовать]");
		await expect(basePage.modal.getByRole("figure", { name: MOCKUP }).getByText("Опубликовать")).toBeVisible();

		await basePage.modal.getByRole("button", { name: "Save" }).click();
		await expect(basePage.modal).not.toBeVisible();
		await expect(mockup.getByText("Опубликовать")).toBeVisible();
		await expect(mockup.getByText("Отмена")).toBeVisible();
		await editor.assertMarkdownContains("[Опубликовать]");
	});

	editorTest("its source is highlighted in the editing window", async ({ editor, basePage, sharedPage }) => {
		await editor.setMarkdown('```salt\n{+\n  Имя | "Иван   "\n  [Отмена] | [<b>Сохранить]\n}\n```');
		await sharedPage.getByRole("figure", { name: MOCKUP }).dblclick();
		const code = basePage.modal.getByRole("code");
		await expect(code.getByText("[Отмена]")).toBeVisible();

		const classOf = (text: string) => code.getByText(text).first().getAttribute("class");
		const plain = await classOf("Имя");
		expect(await classOf("[Отмена]")).not.toBe(plain);
		expect(await classOf('"Иван')).not.toBe(plain);

		await basePage.modal.getByRole("button", { name: "Save" }).click();
		await expect(basePage.modal).not.toBeVisible();
	});

	editorTest("keeps its fields and buttons out of reach", async ({ editor, sharedPage }) => {
		await editor.setMarkdown('```salt\n{+\n  Имя | <input value="Иван">\n  <button>Отправить</button>\n}\n```');
		const mockup = sharedPage.getByRole("figure", { name: MOCKUP });
		await expect(mockup.getByText("Отправить")).toBeVisible();

		const field = mockup.getByRole("textbox");
		const button = mockup.getByRole("button", { name: "Отправить" });
		await field.focus();
		await expect(field).not.toBeFocused();
		await button.focus();
		await expect(button).not.toBeFocused();
	});

	editorTest("scrolls sideways at its own size, in the container of wide tables", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(WIDE);
		const mockup = sharedPage.getByRole("figure", { name: MOCKUP });
		const last = mockup.getByText("Кнопка номер 12");
		await expect(last).toBeVisible();
		expect(await scaleOf(mockup)).toBe("none");

		// The container of wide tables: it scrolls, and fades the edge that has more to show.
		const container = () =>
			mockup.evaluate((canvas) => {
				const wrapper = canvas.closest(".width-wrapper");
				const scroller = wrapper.querySelector(".scrollableContent");
				const shown = (side: string) => {
					const shadow = wrapper.querySelector(`.shadow-box.${side}`);
					return Boolean(shadow) && getComputedStyle(shadow).display !== "none";
				};
				return {
					box: scroller.getBoundingClientRect().toJSON() as Box,
					scrolls: scroller.scrollWidth > scroller.clientWidth,
					left: shown("left"),
					right: shown("right"),
				};
			});
		const before = await container();
		expect(before.scrolls).toBe(true);
		expect(before.right).toBe(true);

		await mockup.hover();
		await sharedPage.mouse.wheel(4000, 0);
		await expect.poll(async () => right(await last.boundingBox())).toBeLessThanOrEqual(right(before.box));
		await expect.poll(async () => (await container()).left).toBe(true);
	});

	editorTest(
		"draws a flow of screens written as PlantUML without the diagram service",
		async ({ editor, sharedPage }) => {
			const serviceCalls: string[] = [];
			sharedPage.on("request", (request) => {
				if (/plantuml|diagram-renderer/i.test(request.url())) serviceCalls.push(request.url());
			});
			await editor.setMarkdown(FLOW);

			const flow = sharedPage.getByRole("figure", { name: MOCKUP });
			for (const text of ["Начать экспорт", "Сборка", "Файл готов", "Не удалось", "Повторить"]) {
				await expect(flow.getByText(text, { exact: true }).first()).toBeVisible();
			}
			await editor.assertMarkdownContains("```plantuml\n@startuml\n:{{");
			expect(serviceCalls).toEqual([]);
		},
	);

	editorTest(
		"lays a flow out evenly: the question halfway, labels on their lines",
		async ({ editor, sharedPage }) => {
			await editor.setMarkdown(FLOW);
			const flow = sharedPage.getByRole("figure", { name: MOCKUP });
			await expect(flow.getByText("Файл готов")).toBeVisible();

			const card = await cardOf(flow.getByText("Сборка", { exact: true }));
			const question = flow.getByText("Собралось?", { exact: true });
			// The question stands on the line, then the line forks into the ways.
			const fork = await question.evaluate(
				(node) => node.nextElementSibling.nextElementSibling.getBoundingClientRect().toJSON() as Box,
			);
			expect(Math.abs(middleY(await question.boundingBox()) - (card.y + card.height + fork.y) / 2)).toBeLessThan(
				2,
			);

			// A label sits halfway along the straight part of its line: from where a fork's curve ends to where the
			// arrowhead begins.
			for (const text of ["Начать экспорт", "да", "ошибка"]) {
				const label = flow.getByText(text, { exact: true });
				const { line, end } = await label.evaluate((node) => {
					const [first, ...rest] = Array.from(node.parentElement.children).filter((part) => part !== node);
					const last = rest.at(-1);
					const box = last.getBoundingClientRect();
					return {
						line: first.getBoundingClientRect().toJSON() as Box,
						end: last.classList.contains("salt-flow-head") ? box.top : box.bottom,
					};
				});
				const box = await label.boundingBox();
				expect(Math.abs(middleX(box) - middleX(line))).toBeLessThan(1);
				expect(Math.abs(middleY(box) - (line.y + end) / 2)).toBeLessThan(1.5);
			}
		},
	);

	editorTest(
		"a note stands beside its screen, which stays on the line; a long label wraps",
		async ({ editor, sharedPage }) => {
			const long = "Экспортировать каталог целиком, со всеми вложенными статьями и картинками";
			await editor.setMarkdown(
				FLOW.replace("-> Начать экспорт;", `-> ${long};`).replace(
					"if (Собралось?)",
					"note right\nСборка идет в фоне,\nэкспорт можно закрыть\nend note\nif (Собралось?)",
				),
			);
			const flow = sharedPage.getByRole("figure", { name: MOCKUP });
			const note = flow.getByText("Сборка идет в фоне");
			await expect(note).toBeVisible();
			const screen = flow.getByText("Сборка", { exact: true });
			const card = await cardOf(screen);
			// The line that comes down to the screen: its card stays on it, the note goes beside.
			const line = await screen.evaluate(
				(node) =>
					node
						.closest("[data-node]")
						.previousElementSibling.firstElementChild.getBoundingClientRect()
						.toJSON() as Box,
			);
			expect(Math.abs(middleX(card) - middleX(line))).toBeLessThan(1);
			expect((await note.boundingBox()).x).toBeGreaterThan(card.x + card.width);

			const label = await flow.getByText(long).boundingBox();
			const short = await flow.getByText("да", { exact: true }).boundingBox();
			expect(label.height).toBeGreaterThan(short.height * 1.5);
		},
	);

	editorTest("draws an arrow back beside the column, with its label", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(
			FLOW.replace("repeat while (Повторить)", "repeat while (Повторить, пока не соберётся)"),
		);
		const flow = sharedPage.getByRole("figure", { name: MOCKUP });
		const label = flow.getByText("Повторить, пока не соберётся");
		await expect(label).toBeVisible();
		const { column, cards, line } = await label.evaluate((node) => {
			const drawn = node.closest(".salt-flow");
			return {
				column: drawn.getBoundingClientRect().toJSON() as Box,
				cards: Array.from(drawn.querySelectorAll("[data-node] .salt > *"), (card) =>
					card.getBoundingClientRect().toJSON(),
				) as Box[],
				line: drawn.querySelector('g[data-of="link"] path').getBoundingClientRect().toJSON() as Box,
			};
		});
		// A long label gets room beside the column: it stays inside the flow, which a page would clip.
		const labelBox = await label.boundingBox();
		expect(labelBox.x + labelBox.width).toBeLessThanOrEqual(column.x + column.width + 0.5);
		// …and on its line, off every screen.
		expect(cards).toHaveLength(4);
		for (const box of cards) {
			const apart =
				labelBox.x >= box.x + box.width ||
				labelBox.x + labelBox.width <= box.x ||
				labelBox.y >= box.y + box.height ||
				labelBox.y + labelBox.height <= box.y;
			expect(apart).toBe(true);
		}
		const failed = await cardOf(flow.getByText("Не удалось", { exact: true }));
		const building = await cardOf(flow.getByText("Сборка", { exact: true }));
		expect(line.x + line.width).toBeGreaterThan(failed.x + failed.width);
		expect(line.y).toBeLessThan(building.y + building.height);
		expect(line.y + line.height).toBeGreaterThan(failed.y);
	});

	editorTest("sits straight on the page: no backdrop, no size handle", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(WIDE.replace("```salt", "```salt {scale=320px}"));
		const mockup = sharedPage.getByRole("figure", { name: MOCKUP });
		await expect(mockup.getByText("Кнопка номер 12")).toBeVisible();
		await mockup.click();

		expect(await mockup.evaluate((canvas) => getComputedStyle(canvas).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
		await expect(sharedPage.getByTestId("component-resizer")).toHaveCount(0);
		expect(await scaleOf(mockup)).toBe("none");
		await editor.assertMarkdownContains("```salt {scale=320px}");
	});

	editorTest("puts a label level with the empty field beside it", async ({ editor, sharedPage }) => {
		await editor.setMarkdown('```salt\n{+\n  Название | "                    "\n}\n```');
		const mockup = sharedPage.getByRole("figure", { name: MOCKUP });
		const label = mockup.getByText("Название");
		await expect(label).toBeVisible();

		// The field is drawn, not a form control: it has no role and, being empty, no text to find it by.
		const field = await mockup.evaluate(
			(canvas) => canvas.querySelector(".salt-input").getBoundingClientRect().toJSON() as Box,
		);
		expect(Math.abs(middleY(await label.boundingBox()) - middleY(field))).toBeLessThan(2);
	});

	for (const side of ["left", "right"] as const) {
		editorTest(`aligned ${side}, stands at that edge at its own width`, async ({ editor, sharedPage }) => {
			await editor.setMarkdown(
				`Абзац над макетом.\n\n\`\`\`salt {float=${side}}\n{+\n  [Отмена] | [Сохранить]\n}\n\`\`\`\n\nТекст рядом с макетом.`,
			);
			const mockup = sharedPage.getByRole("figure", { name: MOCKUP });
			await expect(mockup.getByText("Сохранить")).toBeVisible();

			// A paragraph spans the text column, edge to edge.
			const column = await sharedPage.getByText("Абзац над макетом.").boundingBox();
			const card = await cardOf(mockup.getByText("Сохранить"));
			const text = await sharedPage.getByText("Текст рядом с макетом.").boundingBox();
			expect(card.width).toBeLessThan(column.width / 2);
			if (side === "left") expect(Math.abs(card.x - column.x)).toBeLessThan(2);
			else expect(Math.abs(right(column) - right(card))).toBeLessThan(2);
			// The text goes beside the mockup, not under it.
			expect(text.y).toBeLessThan(card.y + card.height);
		});
	}

	for (const side of ["left", "right"] as const) {
		editorTest(`aligned ${side}, stands off the text as a picture does`, async ({ editor, sharedPage }) => {
			await editor.setMarkdown(
				`Абзац над макетом.\n\n\`\`\`salt {float=${side}}\n{+\n  [Отмена] | [Сохранить]\n}\n\`\`\`\n\nТекст рядом с макетом.`,
			);
			const mockup = sharedPage.getByRole("figure", { name: MOCKUP });
			await expect(mockup.getByText("Сохранить")).toBeVisible();

			const card = await cardOf(mockup.getByText("Сохранить"));
			const { aside, frame, paragraph } = await mockup.evaluate((figure) => {
				const text = [...document.querySelectorAll("p")].find(
					(p) => p.textContent === "Текст рядом с макетом.",
				);
				return {
					aside: figure.closest("[data-float]").getBoundingClientRect().toJSON() as Box,
					frame: (figure.closest(".salt-canvas") ?? figure.querySelector(".salt-canvas"))
						.getBoundingClientRect()
						.toJSON() as Box,
					paragraph: text.getBoundingClientRect().toJSON() as Box,
				};
			});
			// The text keeps the float's margin from the card itself, as from a picture: no room for a shadow between.
			if (side === "left") expect(Math.abs(right(card) - right(aside))).toBeLessThan(2);
			else expect(Math.abs(card.x - aside.x)).toBeLessThan(2);
			// The selection frame starts level with the paragraph beside it.
			expect(Math.abs(frame.y - paragraph.y)).toBeLessThan(2);
		});
	}

	editorTest("keeps every cell of a lined table as tall as its row", async ({ editor, sharedPage }) => {
		await editor.setMarkdown("```salt\n{#\n  Статья | Статус\n  Тарифы<br>по<br>картам | готово\n}\n```");
		const mockup = sharedPage.getByRole("figure", { name: MOCKUP });
		await expect(mockup.getByText("готово")).toBeVisible();

		const tall = await mockup.getByText("Тарифы").boundingBox();
		const short = await mockup.getByText("готово").boundingBox();
		expect(short.height).toBeCloseTo(tall.height, 0);
	});

	editorTest(
		"draws an agent answer written as PlantUML without the diagram service",
		async ({ editor, sharedPage }) => {
			const serviceCalls: string[] = [];
			sharedPage.on("request", (request) => {
				if (/plantuml|diagram-renderer/i.test(request.url())) serviceCalls.push(request.url());
			});
			await editor.setMarkdown("```plantuml\n@startsalt\n{ [Отмена] | [<b>Сохранить] }\n@endsalt\n```");

			const mockup = sharedPage.getByRole("figure", { name: MOCKUP });
			await expect(mockup.getByText("Сохранить")).toBeVisible();
			await editor.assertMarkdownContains("```plantuml\n@startsalt");
			expect(serviceCalls).toEqual([]);
		},
	);

	editorTest("follows the dark theme", async ({ editor, sharedPage, basePage }) => {
		await editor.setMarkdown("```salt\n[Готово]\n```");
		const label = sharedPage.getByRole("figure", { name: MOCKUP }).getByText("Готово");
		await expect(label).toBeVisible();
		const color = () => label.evaluate((node) => getComputedStyle(node).color);
		const light = await color();
		await editor.forceSave();

		await sharedPage.evaluate(() => {
			const key = "app-settings-cache";
			const cache = JSON.parse(window.localStorage.getItem(key) ?? '{"state":{"values":{}},"version":1}');
			cache.state = cache.state ?? {};
			cache.state.values = cache.state.values ?? {};
			cache.state.values.general = { ...cache.state.values.general, theme: "dark" };
			window.localStorage.setItem(key, JSON.stringify(cache));
		});
		await sharedPage.reload();
		await basePage.waitForLoad();
		await expect(label).toBeVisible();
		expect(await color()).not.toBe(light);
	});

	editorTest(
		"goes back to a code block when @startsalt is removed from a plantuml block",
		async ({ editor, basePage, sharedPage }) => {
			await editor.setMarkdown("```plantuml\n@startsalt\n{ [OK] }\n@endsalt\n```");
			const mockup = sharedPage.getByRole("figure", { name: MOCKUP });
			await expect(mockup.getByText("OK")).toBeVisible();

			await mockup.dblclick();
			const code = basePage.modal.getByRole("code");
			await expect(code).toBeVisible();
			await code.getByText("@startsalt").dblclick();
			await sharedPage.keyboard.press("Backspace");
			await basePage.modal.getByRole("button", { name: "Save" }).click();

			await expect(mockup).toHaveCount(0);
			await editor.assertMarkdownContains("```plantuml\n");
			await editor.assertMarkdownContains("{ [OK] }");
			// The markdown above already held both; what the edit changed is the line it took out.
			expect(await editor.markdown()).not.toContain("@startsalt");
		},
	);
});

editorTest.describe("UI mockup on paper", () => {
	// The print preview outlives the test unless dismissed, and the next test would type into a document the export
	// is still rewriting (see openapi-print.spec.ts).
	editorTest.afterEach(async ({ sharedPage }) => {
		const preview = printPreview(sharedPage);
		const close = preview.getByRole("button", { name: "Close", exact: true });
		if (await close.count()) await close.click();
		await expect(preview).toHaveCount(0);
	});

	editorTest(
		"a wide flow and a wide mockup shrink to the page, all of them on it",
		async ({ editor, sharedPage }) => {
			await editor.setMarkdown([WIDE_FLOW, "", WIDE].join("\n"));
			const mockups = sharedPage.getByRole("figure", { name: MOCKUP });
			await expect(mockups.getByText("Третья наличными")).toBeVisible();
			await expect(mockups.getByText("Кнопка номер 12")).toBeVisible();
			await editor.forceSave();

			await sharedPage.getByTestId("catalog-actions").click();
			await sharedPage.getByRole("menuitem", { name: /Export/i }).click();
			await sharedPage.getByRole("menuitem", { name: /Catalog to PDF/i }).click();
			await sharedPage.getByRole("button", { name: /Open print dialog/i }).click();
			const preview = printPreview(sharedPage);
			await expect(preview).toBeVisible({ timeout: PRINT_PREVIEW });

			await editorTest.step(
				"a wide flow shrinks to the page from its corner, all of it on the page",
				async () => {
					const printed = preview
						.getByRole("figure", { name: MOCKUP })
						.filter({ hasText: "Третья наличными" });
					const drawn = () =>
						printed.evaluate((canvas) => {
							const flow = canvas.querySelector(".salt-flow");
							return {
								transform: getComputedStyle(flow).transform,
								box: flow.getBoundingClientRect().toJSON() as Box,
							};
						});
					await expect.poll(async () => (await drawn()).transform).not.toBe("none");
					const page = await printed.boundingBox();
					const { box } = await drawn();
					expect.soft(box.x).toBeGreaterThanOrEqual(page.x - 0.5);
					expect.soft(right(box)).toBeLessThanOrEqual(right(page) + 0.5);
				},
			);

			await editorTest.step("a wide mockup shrinks to the page instead of scrolling", async () => {
				const printed = preview.getByRole("figure", { name: MOCKUP }).filter({ hasText: "Кнопка номер 12" });
				const last = printed.getByText("Кнопка номер 12");
				await expect.poll(() => scaleOf(printed)).not.toBe("none");
				expect.soft(right(await last.boundingBox())).toBeLessThanOrEqual(right(await printed.boundingBox()));
			});
		},
	);
});
