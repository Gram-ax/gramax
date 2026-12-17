import { PRINT_CATALOG, PRINT_PREVIEW } from "@utils/budgets";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { TextItem } from "pdfjs-dist/types/src/display/api";
import { expect, type Locator, type Page, type TestInfo } from "playwright/test";

/**
 * How a catalog with an OpenAPI block comes out on paper.
 *
 * The catalog next to this file is the reported case in miniature: an ordinary article, then an article
 * whose only content is a block whose `info.description` is longer than a page and opens with `# `. Printed,
 * that block used to land on one page box whole — the article title was left alone on the page before it,
 * a thousand pixels of description went under `overflow: hidden`, and in print, where the clip is lifted,
 * the tail spilled over the page-number strip and onto the next sheet.
 *
 * Runnable only because `NO_PRINT` (base.fixture) stops the export just before `window.print()`: the
 * browser's dialog is modal and would hang the worker, while the paginated pages stay in the document.
 */
catalogTest.use({
	startUrl: "/print-layout/1-plain",
	dir: new URL(".", import.meta.url),
	isolated: true,
});

// Each test exports the whole catalog, and the catalog holds a 31-row table that is dealt out row by row —
// about twice what the default budget leaves once the worker has been running a while; the light-theme
// test reads the result a dozen ways after that, the PDF among them.
catalogTest.setTimeout(180_000);

// The preview is a bottom view that outlives the test unless dismissed — nothing reloads the page between
// scenarios in a worker, and the next test's seeding would run against a document the export is still
// rewriting.
const printPreview = (page: Page) => page.getByRole("region", { name: "Print preview" });
const closePreviewButton = (page: Page) => printPreview(page).getByRole("button", { name: "Close", exact: true });

catalogTest.afterEach(async ({ sharedPage }) => {
	const close = closePreviewButton(sharedPage);
	if (await close.count()) await close.click();
	// Closing means unmounting every page box the export built, and on a loaded worker that outruns the
	// project's 7s default: the scenario that had already passed went red in its own cleanup. Given the
	// same patience the rest of the file gives the export.
	await expect(printPreview(sharedPage)).toHaveCount(0, { timeout: PRINT_PREVIEW });
});

// Waited for, not just clicked: outside CI `actionTimeout` is 1200ms, and a menu that opens a frame late —
// which it does on a loaded machine — turns into a red test that has nothing to do with what is asserted.
const open = async (target: Locator) => {
	await expect(target).toBeVisible();
	await target.click();
};

const exportCatalogToPdf = async (page: Page) => {
	// The page is shared by the worker, and a spec that ran before this one may have left the viewport
	// another size — which changes the article's width, the scale a wide table is fitted at, and therefore
	// how many pages anything takes. Everything asserted below is about pagination, so pagination is given
	// the same window every time.
	await page.setViewportSize({ width: 1280, height: 720 });
	await open(page.getByRole("button", { name: "Share", exact: true }));
	const exportPopover = page.getByRole("dialog");
	await open(exportPopover.getByRole("radio", { name: "Export", exact: true }));
	await open(exportPopover.getByRole("tab", { name: "Catalog", exact: true }));
	await open(exportPopover.getByRole("radio", { name: "PDF", exact: true }));
	await open(page.getByRole("button", { name: /^Download PDF$/ }));
	await expect(printPreview(page)).toBeVisible({ timeout: PRINT_CATALOG });
	// biome-ignore lint/plugin: the document element of @gramax/openapi-viewer has no role or name
	await expect(page.locator(".print-body openapi-doc").first()).toBeVisible({ timeout: PRINT_PREVIEW });
};

// A page box clips on screen and stops clipping in print, so content that does not fit is not lost — it is
// printed over the page's own footer and over the sheet boundary. Overflow here is the defect itself, measured
// where it happens rather than through what it looks like afterwards.
const overflowingPages = (page: Page) =>
	page.evaluate(() =>
		[...document.querySelectorAll(".print-body > .page > .page-content")]
			.map((content, index) => ({
				index,
				over: content.scrollHeight - content.clientHeight,
				// Кто именно не влез и из чего складывается высота. Голое «страница переполнена на 13» не
				// говорит ни чей это узел, ни чьё поле не зарезервировали: без разбора остаётся гадать.
				children: [...content.children].map((child) => {
					const style = getComputedStyle(child);
					return {
						tag: child.tagName.toLowerCase(),
						cls: String((child as HTMLElement).className || "").slice(0, 40),
						height: Math.round(child.getBoundingClientRect().height),
						marginTop: Math.round(Number.parseFloat(style.marginTop)),
						marginBottom: Math.round(Number.parseFloat(style.marginBottom)),
						text: (child.textContent || "").trim().slice(0, 40),
					};
				}),
				boxHeight: Math.round(content.clientHeight),
				padding: getComputedStyle(content).padding,
				// Последние вложенные узлы блока: страница переполняется на высоту того, кого положили
				// сверх остатка, и без него видно только сумму, а не виновника.
				blockTail: [...(content.querySelector("[data-testid='open-api'] .doc-body")?.children ?? [])]
					.slice(-3)
					.map((child) => {
						const style = getComputedStyle(child);
						return {
							cls: String((child as HTMLElement).className || "").slice(0, 30),
							height: Math.round(child.getBoundingClientRect().height),
							margins: `${Math.round(Number.parseFloat(style.marginTop))}/${Math.round(Number.parseFloat(style.marginBottom))}`,
							text: (child.textContent || "").trim().slice(0, 30),
						};
					}),
			}))
			.filter((page) => page.over > 1),
	);

// Числа говорят, на сколько и чей узел, но не показывают, как это выглядит на листе. Снимок
// переполненной страницы прикладывается к отчёту — читать его быстрее, чем восстанавливать по суммам.
const attachOverflowingPage = async (page: Page, index: number, testInfo: TestInfo) => {
	await page.evaluate((index) => {
		document.querySelectorAll(".print-body > .page")[index]?.scrollIntoView({ block: "center" });
	}, index);
	await testInfo.attach(`переполненная страница ${index}`, {
		body: await page.screenshot(),
		contentType: "image/png",
	});
};

// "A new article starts a new page" is the rule; "and then the page stays empty" is not. The block could not
// start on the title's page while it was indivisible, so the title got a page to itself. Not merely "an
// openapi-doc is on that page": the paginator clones the shell as page chrome, so an empty one can sit beside
// the title while the document itself starts overleaf — which is the defect, exactly as it looked. What has to
// be there is the block's own beginning.
const titlePage = (page: Page) =>
	page.evaluate(() => {
		const pages = [...document.querySelectorAll(".print-body > .page")];
		const page = pages.find((candidate) =>
			[...candidate.querySelectorAll("h1")].some((heading) => heading.textContent?.includes("Статья с OpenAPI")),
		);
		const text = page?.textContent ?? "";
		return {
			found: !!page,
			apiTitle: text.includes("Массовый импорт конфигураций"),
			descriptionStart: text.includes("Оркестратор позволяет создавать данные на Платформе"),
		};
	});

// The description alone is longer than a page. Splitting it means its own box repeats as page chrome, so the
// text keeps the description's width, size and colour on every page it runs onto.
const descriptionSpread = (page: Page) =>
	page.evaluate(() => {
		const pages = [...document.querySelectorAll(".print-body > .page")];
		const holding = (selector: string) => pages.filter((page) => page.querySelector(selector)).length;
		return { block: holding("openapi-doc"), description: holding(".description") };
	});

// `# ` at the top of an `info.description` is how specs are written, and Markdown in an article never produces
// an `h1` — the article title owns that level. The description went through a different renderer, so it did,
// and `h1` is exactly what the export reads as "start a new page here".
const descriptionHeadings = (page: Page) =>
	page.evaluate(() =>
		[...document.querySelectorAll(".print-body openapi-doc .description :is(h1,h2,h3,h4,h5,h6)")].map((heading) =>
			heading.tagName.toLowerCase(),
		),
	);

// Rows and code lines are counted elsewhere, and a description that lost its paragraphs and lists would still
// satisfy both of those and still spread over several pages. These are one anchor from every kind of block the
// description is made of, in the order they appear in the spec.
const DESCRIPTION_ANCHORS = [
	"Особенности API",
	"Оркестратор позволяет создавать данные на Платформе",
	"регистрация устройства",
	"создание правил МСЭ",
	"Аутентификация",
	"p12-сертификат",
	"Авторизация",
	"Файлы",
	"networks_input.csv",
	"Проверка выполнения",
	"Полный ответ метода проверки",
	"Примеры CSV",
	"bankomat-ce10b-SPOKE-1",
];

// Read from the description's own fragments and nowhere else: half of these words appear again in the
// operations below — "создание правил МСЭ" is also the summary of POST /rules — so a search over the whole page
// would stay green while the list item that says it was dropped.
const anchorPositions = (page: Page) =>
	page.evaluate((needles: string[]) => {
		const text = [...document.querySelectorAll(".print-body openapi-doc .description")]
			.map((part) => part.textContent ?? "")
			.join("\n");
		return needles.map((needle) => text.indexOf(needle));
	}, DESCRIPTION_ANCHORS);

// The CSV example in the description is 31 rows -- longer than a page, as customer specs are. Nothing in the
// print pipeline recognised a Markdown table (the article's own handler goes by `data-component="table"`, which
// markdown-it never writes), so it was placed whole and clipped. Splitting it means the header row is repeated
// on each part, and every page has to budget for it. `cpe_template` is a column of the long example only -- the
// description holds a second, short table whose parts would otherwise be counted here and make "split into
// parts" true without splitting.
const descriptionTable = (page: Page) =>
	page.evaluate(() => {
		const parts = [...document.querySelectorAll<HTMLElement>(".print-body > .page table")].filter((part) =>
			part.querySelector("thead")?.textContent?.includes("cpe_template"),
		);
		return {
			parts: parts.length,
			rows: parts.reduce((sum, part) => sum + part.querySelectorAll("tbody tr").length, 0),
			withoutHeader: parts.filter((part) => !part.querySelector("thead th")).length,
		};
	});

// Splitting a code block is `CodeBlockPaginator`'s job, and it deals out `.code-line` elements from a
// `.child-wrapper` — markup the article renderer builds while it highlights, and markdown-it does not. The first
// description code block too tall for what was left of a page took the whole export down with an assertion, so
// the description's blocks are given that shape before the page is measured.
const descriptionCode = (page: Page) =>
	page.evaluate(() => {
		const blocks = [...document.querySelectorAll(".print-body > .page pre")];
		const lines = blocks.flatMap((block) => [...block.querySelectorAll(".code-line")]);
		return {
			blocks: blocks.length,
			rows: lines.filter((line) => (line.textContent ?? "").includes('"row')).length,
			pages: new Set(
				blocks.map((block) =>
					[...document.querySelectorAll(".print-body > .page")].findIndex((page) => page.contains(block)),
				),
			).size,
		};
	});

// The viewer's own panes — examples and code samples, printed in full — are dealt out the same way, and keep the
// highlighting they were drawn with. `markdown` is the class it puts on renderMarkdown output.
const viewerSamples = (page: Page) =>
	page.evaluate(() =>
		[...document.querySelectorAll(".print-body openapi-doc pre")]
			.filter((block) => !block.closest(".markdown"))
			.map((block) => ({
				lines: block.querySelectorAll(".code-line").length,
				tokens: block.querySelectorAll("span[class^='hljs-']").length,
			})),
	);

// Scaling a wide table happens on the way into the block's paginator, and a block short enough to be placed
// whole never reaches it: the fit check comes first. The columns then run off the side of the sheet — which
// nothing measuring heights can see.
const tableOverhang = (page: Page) =>
	page.evaluate(() =>
		[...document.querySelectorAll(".print-body > .page")].flatMap((page) => {
			const content = page.querySelector(".page-content") as HTMLElement;
			const right = content.getBoundingClientRect().right;
			return [...page.querySelectorAll(".openapi-table-scroll table")]
				.map((table) => Math.round(table.getBoundingClientRect().right - right))
				.filter((over) => over > 1);
		}),
	);

// The marker sits in the last column of the short spec's table — the column that runs off the page when the
// table is not scaled. Read from the text rather than through a visibility check: at the scale a 18-column table
// is fitted at, waiting for a locator to call that cell visible takes a minute and proves nothing extra.
const printsLastColumn = (page: Page) =>
	page.evaluate(() => document.querySelector(".print-body")?.textContent?.includes("ZZTOPMARK") ?? false);

// A tag's description is the same Markdown as the document's and gets as long. It reached the page through the
// same indivisible run the document description used to.
const tagDescriptionSpread = (page: Page) =>
	page.evaluate(() => {
		const pages = [...document.querySelectorAll(".print-body > .page")];
		return {
			holding: pages.filter((page) => page.querySelector(".section-description")).length,
			end: pages.some((page) => (page.textContent ?? "").includes("SENTINEL-TAG-END")),
		};
	});

// Nothing on paper can be pressed, typed into or switched. The package draws the print layout without the
// screen's controls — search, Authorize, copy buttons, the server switch, the example and schema tabs — and
// prints what they switch between in full. Counted by role under print media, not by class name: a control the
// package renames or adds is still a control.
const controlsOnPaper = async (page: Page) => {
	await page.emulateMedia({ media: "print" });
	const controls = await page.evaluate(() =>
		[
			...document.querySelectorAll<HTMLElement>(
				".print-body openapi-doc :is(button, [role='tab'], [role='combobox'], input, select, textarea)",
			),
		]
			.filter((el) => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))
			.filter((el) => el.getBoundingClientRect().width > 0)
			.map(
				(el) =>
					`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)} «${(el.textContent ?? "").trim().slice(0, 30)}»`,
			),
	);
	await page.emulateMedia({ media: null });
	return controls;
};

// A page that still has room while the block continues overleaf means the budget said no when it had room to
// say yes. That is how a NaN in the running total shows up: `Math.max(undefined, margin)` is NaN, every later
// "does this fit" is false, and each element opens a page of its own.
const sparsePages = (page: Page) =>
	page.evaluate(() => {
		const pages = [...document.querySelectorAll(".print-body > .page")];
		return pages
			.map((page, index) => {
				const content = page.querySelector(".page-content") as HTMLElement;
				const children = [...content.children] as HTMLElement[];
				const last = children[children.length - 1];
				const used = last ? last.getBoundingClientRect().bottom - content.getBoundingClientRect().top : 0;
				// The same run, not merely another block: a page whose successor opens an article starts that
				// article, and stopping early there is the rule, not a defect.
				const next = pages[index + 1];
				const continues =
					!!page.querySelector("openapi-doc") &&
					!!next?.querySelector("openapi-doc") &&
					!next.querySelector("h1");
				return { page: index + 1, filled: Math.round((used / content.clientHeight) * 100), continues };
			})
			.filter((page) => page.continues && page.filled < 60)
			.map((page) => `${page.page}: ${page.filled}%`);
	});

// The number in the bottom strip is a CSS counter, so it reaches paper as ordinary text. The viewer's own
// `<main class="page">` used to increment that counter too, so on a catalog with an OpenAPI block the numbers
// skipped. The sheet size and margins are pdf-export-sheet.spec.ts's, on a catalog without OpenAPI, where that
// `<main>` never appears.
const sheetNumbers = async (page: Page) => {
	// The options the CLI's exporter passes (gramax-export-pdf).
	const pdf = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
	const document = await getDocument({ data: new Uint8Array(pdf) }).promise;
	const sheets: { page: number; y: number }[][] = [];
	for (let index = 1; index <= document.numPages; index++) {
		const sheet = await document.getPage(index);
		const view = sheet.getViewport({ scale: 1 });
		const text = await sheet.getTextContent();
		sheets.push(
			text.items
				.filter((item): item is TextItem => "str" in item && /^\d+$/.test(item.str.trim()))
				// Right of article content, and a number and nothing else.
				.filter((item) => item.transform[4] > view.width * 0.8)
				.map((item) => ({ page: Number(item.str.trim()), y: Math.round(item.transform[5]) })),
		);
	}

	// The strip is the lowest text on a sheet; a numeric cell in the last column of a table is not. The line is
	// measured, not assumed, because where it lands depends on the font the machine draws with.
	const stripY = Math.min(...sheets.flatMap((footer) => footer.map((item) => item.y)));
	return {
		sheets: document.numPages,
		numbers: sheets.map((footer) =>
			footer.filter((item) => Math.abs(item.y - stripY) <= 4).map((item) => item.page),
		),
	};
};

catalogTest.describe("A catalog with an OpenAPI block in the PDF export", () => {
	// One export, read every way the layout can go wrong. Each step stands on its own and checks softly, so
	// the report names every broken invariant of the same print, not only the first.
	catalogTest("prints the catalog in the light theme", async ({ sharedPage, basePage }, testInfo) => {
		await basePage.waitForLoad();
		await exportCatalogToPdf(sharedPage);

		await catalogTest.step("Fills no page past its own height", async () => {
			const overflow = await overflowingPages(sharedPage);
			if (overflow.length) await attachOverflowingPage(sharedPage, overflow[0].index, testInfo);
			expect.soft(overflow, `страницы переполнены: ${JSON.stringify(overflow)}`).toEqual([]);
		});

		await catalogTest.step("Opens the block on the page its article title opens", async () => {
			expect.soft(await titlePage(sharedPage)).toEqual({ found: true, apiTitle: true, descriptionStart: true });
		});

		await catalogTest.step("Spreads the description over as many pages as it needs", async () => {
			const spread = await descriptionSpread(sharedPage);
			expect.soft(spread.block).toBeGreaterThan(1);
			expect.soft(spread.description).toBeGreaterThan(1);
		});

		await catalogTest.step("Reads a heading in the spec as content, not as an article", async () => {
			const headings = await descriptionHeadings(sharedPage);
			expect.soft(headings.length).toBeGreaterThan(0);
			expect.soft(headings.filter((tag) => tag === "h1")).toEqual([]);
		});

		await catalogTest.step(
			"Keeps every part of the description, not only the parts a counter watches",
			async () => {
				const found = await anchorPositions(sharedPage);
				expect.soft(DESCRIPTION_ANCHORS.filter((_, index) => found[index] < 0)).toEqual([]);
				// And in the order the spec writes them: a fragment dealt onto the wrong page would still be found.
				expect.soft(found).toEqual([...found].sort((left, right) => left - right));
			},
		);

		await catalogTest.step("Deals a long description table out row by row", async () => {
			const table = await descriptionTable(sharedPage);
			expect.soft(table.parts).toBeGreaterThan(1);
			expect.soft(table.rows).toBe(31);
			expect.soft(table.withoutHeader).toBe(0);
		});

		await catalogTest.step("Deals a long code block out line by line", async () => {
			const code = await descriptionCode(sharedPage);
			// 32 rows in the long sample, none of them lost, and it did not fit on one page.
			expect.soft(code.rows).toBe(32);
			expect.soft(code.pages).toBeGreaterThan(1);

			const samples = await viewerSamples(sharedPage);
			expect.soft(samples.length).toBeGreaterThan(0);
			expect.soft(samples.filter((sample) => sample.lines === 0)).toEqual([]);
			expect.soft(samples.filter((sample) => sample.tokens > 0).length).toBeGreaterThan(0);
		});

		await catalogTest.step("Fits a wide table even when the block itself fits", async () => {
			expect.soft(await tableOverhang(sharedPage)).toEqual([]);
			expect.soft(await printsLastColumn(sharedPage)).toBe(true);
		});

		await catalogTest.step("Spreads a long tag description the way it spreads the document's", async () => {
			const tagPages = await tagDescriptionSpread(sharedPage);
			expect.soft(tagPages.end).toBe(true);
			expect.soft(tagPages.holding).toBeGreaterThan(1);
		});

		await catalogTest.step("Leaves the screen's own controls off the paper", async () => {
			expect.soft(await controlsOnPaper(sharedPage)).toEqual([]);
		});

		await catalogTest.step("Fills a page before opening the next one", async () => {
			expect.soft(await sparsePages(sharedPage)).toEqual([]);
		});

		await catalogTest.step("Numbers every sheet once, 1 to N", async () => {
			const boxes = await printPreview(sharedPage).getByRole("group", { name: "Page", exact: true }).count();
			const { sheets, numbers } = await sheetNumbers(sharedPage);
			expect.soft(sheets).toBe(boxes);
			expect.soft(numbers).toEqual(Array.from({ length: boxes }, (_, index) => [index + 1]));
		});
	});

	catalogTest("prints on white paper whatever theme the reader is in", async ({ sharedPage, basePage }) => {
		await basePage.waitForLoad();

		// The reader's own setting, not a class written by hand: the app reads it at boot and writes the
		// theme onto the document — a class on <html>, an attribute on <body> (Theme/utils.ts) — and
		// everything downstream keys off those two ancestors — including the viewer, which takes its tokens
		// from the app's own theme (`core/ui-kit/index.css`, dark half under `@media not print`) and gates
		// its own `dark:` utilities the same way.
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
		await expect.poll(() => sharedPage.evaluate(() => document.documentElement.className)).toBe("dark");

		await exportCatalogToPdf(sharedPage);

		// Nothing about exporting changes what the reader is looking at. The theme lives on the document
		// itself, so switching it to get a white sheet would repaint the whole app in front of them.
		expect(await sharedPage.evaluate(() => document.documentElement.className)).toBe("dark");

		// A colour is light or dark by its luminance, not by which token it came from.
		const ink = () =>
			sharedPage.evaluate(() => {
				const luminance = (colour: string) => {
					const [red, green, blue] = (colour.match(/[\d.]+/g) ?? ["0", "0", "0"]).map(Number);
					return (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
				};
				// От карточки, а не от первой копии элемента: блок делится по страницам, и на первой из них
				// стоит повторяемая шапка — сам `openapi-doc` там есть, а карточки в нём нет.
				const card = document.querySelector(".print-body .op-card") as HTMLElement;
				const page = card.closest(".page") as HTMLElement;
				const probe = document.createElement("div");
				probe.style.background = "var(--color-article-bg)";
				page.appendChild(probe);
				const paper = luminance(getComputedStyle(probe).backgroundColor);
				probe.remove();

				const doc = card.closest("openapi-doc") as HTMLElement;
				// The card, not the element: the viewer paints no surface of its own — `openapi-doc` and its
				// page shell are transparent, and what carries the block's ground is the operation card.
				return {
					paper,
					text: luminance(getComputedStyle(page).color),
					block: luminance(getComputedStyle(card).backgroundColor),
					blockText: luminance(getComputedStyle(doc).color),
				};
			});

		const onScreen = await ink();
		await sharedPage.emulateMedia({ media: "print" });
		const onPaper = await ink();
		await sharedPage.emulateMedia({ media: null });

		// On screen the copy belongs to the reader's theme, like everything else in the window.
		expect(onScreen.paper).toBeLessThan(0.3);
		expect(onScreen.blockText).toBeGreaterThan(0.7);

		// On paper it is dark ink on white, and print media is the whole of what got it there: every dark
		// block in the palette is written `@media not print`, the package's own included.
		expect(onPaper.paper).toBeGreaterThan(0.9);
		expect(onPaper.block).toBeGreaterThan(0.9);
		expect(onPaper.text).toBeLessThan(0.3);
		expect(onPaper.blockText).toBeLessThan(0.3);

		await closePreviewButton(sharedPage).click();
		await expect(printPreview(sharedPage)).toHaveCount(0);
		expect(await sharedPage.evaluate(() => document.documentElement.className)).toBe("dark");

		// Left as the file found it: the scenarios after this one export in the default theme.
		await sharedPage.evaluate(() => {
			const key = "app-settings-cache";
			const cache = JSON.parse(window.localStorage.getItem(key) ?? '{"state":{"values":{}},"version":1}');
			cache.state.values.general = { ...cache.state.values.general, theme: "light" };
			window.localStorage.setItem(key, JSON.stringify(cache));
		});
		await sharedPage.reload();
		await basePage.waitForLoad();
	});
});
