/** biome-ignore-all lint/plugin: Diff state is encoded in decoration classes without accessible roles. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import { evaluateOnApp } from "@utils/app";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { changeBars, changeCounter, diffPanel, expandDeletions, seamIsDrawn, toggleMarker } from "@web/utils/diffSeam";
import { FIXTURES, openSituation, situationCatalog, situationIds } from "./situationCatalog";

type Change = { type: string; node: string; text?: string; attrs?: Record<string, string> };
type DeletedForm = "seam" | "inline" | "tab";
type Changes = { note?: string; expected?: Change[]; deletedForm?: DeletedForm };

const RESOURCE_NODES = new Set(["image", "drawio", "openapi", "diagrams"]);

const situations = situationIds.map((id) => {
	const changes = JSON.parse(readFileSync(join(FIXTURES, id, "changes.json"), "utf8")) as Changes;
	const expected = changes.expected ?? [];
	return {
		id,
		expected,
		deletes: expected.some((change) => change.type === "deleted"),
		deletedForm: expected.some((change) => change.type === "deleted") ? (changes.deletedForm ?? "seam") : null,
		resource: expected.some((change) => change.type === "deleted" && RESOURCE_NODES.has(change.node)),
	};
});

const article = (page: Page) => page.getByTestId("article-editor");
const columnMarkers = (page: Page) => page.getByRole("button", { name: "Deleted column" });
const discard = (page: Page) => page.getByRole("button", { name: "Discard" });

// Inline highlights are decoration spans with no role, and the arrow svg is the only part of a
// zero-width moved marker that has a box.
const anyChange = (page: Page) =>
	changeBars(page)
		.or(columnMarkers(page))
		.or(article(page).locator(".diff-inline-deleted, .diff-inline-inserted, .diff-inline-replaced"))
		.or(page.getByRole("button", { name: /came here from|from here/i }).locator("svg"))
		.or(article(page).locator(".case[data-diff-tab]"));

// Old content keeps its own element and role; the class is the only thing that marks it as deleted.
const deletedContent = (page: Page) => article(page).locator(".diff-deleted-block");
// A resource that cannot be drawn leaves an error alert in its place. Its title is worded per node
// (the image says "Failed to display the image", a diagram "The diagram was not rendered"), so the role is the handle.
const resourceFailure = (scope: Locator) => scope.getByRole("alert");
const changedLinks = (page: Page) => article(page).getByTitle(/^Link address changed/);

// `evaluateOnApp` may replay the call, so a file already gone is left alone.
const removeFromWorkingCopy = (page: Page, path: string) =>
	evaluateOnApp(
		page,
		async (path) => {
			const fp = (await window.app!).wm.current().getFileProvider();
			const file = window.debug.intoPath(path);
			if (await fp.exists(file)) await fp.delete(file);
		},
		path,
	);

const hoverUntilDiscard = async (page: Page, target: Locator) => {
	await expect(async () => {
		await page.mouse.move(0, 0);
		await target.hover();
		await expect(discard(page)).toBeVisible({ timeout: 2_000 });
	}).toPass({ timeout: 20_000 });
};

// Situations with no deletion and no check of their own: each only has to draw without failing and mark its change.
// Two groups keep a group's medians under two minutes.
const PLAIN_SITUATIONS = [
	[
		"code-block-edited",
		"code-block-line-deleted",
		"file-mark-removed",
		"icon-deleted",
		"inline-code-char-deleted",
		"inline-image-deleted",
		"inline-property-bind-changed",
	],
	[
		"mark-added",
		"moved-list-edited",
		"nested-list-item",
		"note-title-edited",
		"repeated-headings",
		"table-cell-edited",
		"table-two-cells-edited",
	],
];
const plainSituations = new Set(PLAIN_SITUATIONS.flat());

test.use({ isolated: false });

test.describe("node type situations", () => {
	PLAIN_SITUATIONS.forEach((group, index) =>
		test(`plain situations draw and mark their change (${index + 1} of ${PLAIN_SITUATIONS.length})`, async ({
			catalogPage,
			sharedPage,
			tempRepoName,
		}) => {
			// 420 s for the situation catalog the first test of a worker prepares, plus 3 × 67.2 s (3 × 71.8 s for the
			// second group), the medians of the 7 tests merged here, rounded up to 30 s.
			test.setTimeout(420_000 + (index === 0 ? 210_000 : 240_000));
			const catalogName = await situationCatalog(catalogPage, sharedPage, tempRepoName);
			for (const id of group)
				await test.step(`${id}: change is visible`, async () => {
					await openSituation(catalogPage, sharedPage, catalogName, id);

					await expect
						.soft(sharedPage.getByRole("heading", { name: "Failed to display the article" }))
						.toHaveCount(0);
					// The first match in DOM may be a collapsed zero-height highlight.
					await expect
						.soft(anyChange(sharedPage).filter({ visible: true }).first())
						.toBeVisible({ timeout: 10_000 });
				});
		}),
	);

	for (const situation of situations.filter(({ id }) => !plainSituations.has(id))) {
		test(`${situation.id}: change is visible`, async ({ catalogPage, sharedPage, tempRepoName }) => {
			test.setTimeout(420_000);
			const catalogName = await situationCatalog(catalogPage, sharedPage, tempRepoName);
			// A block deleted in the editor takes its file out of the catalog: only the old revision still has it.
			if (situation.id === "video-file-deleted")
				await removeFromWorkingCopy(sharedPage, `${catalogName}/${situation.id}/clip.webm`);
			await openSituation(catalogPage, sharedPage, catalogName, situation.id);

			await expect(sharedPage.getByRole("heading", { name: "Failed to display the article" })).toHaveCount(0);
			// A deleted inline node is old content inside a textblock: no role tells it apart.
			const inlineDeletion = article(sharedPage)
				.locator(":is(p, h1, h2, h3, h4, h5, h6) .diff-deleted-block")
				.filter({ visible: true })
				.first();
			if (situation.deletedForm) {
				const drawn: Record<DeletedForm, () => Promise<boolean>> = {
					seam: () => seamIsDrawn(sharedPage),
					inline: async () => (await inlineDeletion.count()) > 0,
					tab: async () => (await sharedPage.getByTitle("Tab deleted").filter({ visible: true }).count()) > 0,
				};
				await expect
					.poll(drawn[situation.deletedForm], {
						message: `the deletion must be drawn as ${situation.deletedForm}`,
						timeout: 10_000,
					})
					.toBe(true);
			} else {
				// The first match in DOM may be a collapsed zero-height highlight.
				await expect(anyChange(sharedPage).filter({ visible: true }).first()).toBeVisible({
					timeout: 10_000,
				});
			}

			if (situation.id === "tab-paragraph-edited") {
				const tabs = article(sharedPage).locator('[data-component="tabs"]');
				await expect(
					tabs.locator(".diff-inline-inserted"),
					"the added words are marked inside the tab",
				).toBeVisible();
				const edited = tabs.getByText(/^Откройте app\.gram\.ax/);
				const [bar, paragraph] = await Promise.all([
					changeBars(sharedPage).first().boundingBox(),
					edited.boundingBox(),
				]);
				if (!bar || !paragraph) throw new Error("the bar and the edited paragraph need a box");
				expect(bar.height, "the bar marks the paragraph, not the whole tab").toBeLessThan(paragraph.height * 2);
				const marker = tabs.getByRole("button", { name: "Deleted", exact: true });
				// The triangle is a pseudo-element, so its box is read from computed styles.
				const triangleTop = await marker.evaluate(
					(node) =>
						node.getBoundingClientRect().top + Number.parseFloat(getComputedStyle(node, "::before").top),
				);
				expect(triangleTop, "the deletion triangle stays clear of the bar above").toBeGreaterThanOrEqual(
					bar.y + bar.height - 0.5,
				);
				await tabs.getByText("Enterprise Server", { exact: true }).click();
				await expect(
					changeBars(sharedPage),
					"switching away from the changed tab takes its bars along",
				).toHaveCount(0);
				await expect(tabs.locator(".case[data-diff-tab]")).toHaveText("Cloud");
				await tabs.getByText("Cloud", { exact: true }).click();
				await expect(changeBars(sharedPage).first(), "switching back brings the bars back").toBeVisible();
			}
			if (situation.id === "list-deletion-between-changes") {
				const marker = article(sharedPage)
					.getByRole("list")
					.getByRole("button", { name: "Deleted", exact: true });
				const [above, below] = await Promise.all([
					changeBars(sharedPage).first().boundingBox(),
					changeBars(sharedPage).nth(1).boundingBox(),
				]);
				if (!above || !below) throw new Error("both neighbours of the deletion need a bar");
				// The triangle is a pseudo-element, so its box is read from computed styles.
				const triangle = await marker.evaluate((node) => {
					const top =
						node.getBoundingClientRect().top + Number.parseFloat(getComputedStyle(node, "::before").top);
					return { top, bottom: top + Number.parseFloat(getComputedStyle(node, "::before").height) };
				});
				expect(triangle.top, "the triangle stays clear of the bar above").toBeGreaterThanOrEqual(
					above.y + above.height - 0.5,
				);
				expect(triangle.bottom, "the triangle stays clear of the bar below").toBeLessThanOrEqual(below.y + 0.5);
			}
			if (situation.id === "tab-inactive-changed") {
				// The tabs block has no role; its component attribute is the only stable handle.
				const tabs = article(sharedPage).locator('[data-component="tabs"]');
				await expect(
					changeBars(sharedPage),
					"a change in a hidden tab draws no bar over the open one",
				).toHaveCount(0);
				// The changed tab is hidden; its header is the only place that tells it apart.
				await expect(tabs.locator(".case[data-diff-tab]"), "the hidden changed tab is marked").toHaveText(
					"Open Source",
				);
				await tabs.getByText("Open Source", { exact: true }).click();
				const edited = tabs.getByText(/^Скачайте приложение/);
				await expect(edited).toBeVisible();
				await expect
					.poll(
						async () => {
							const [stripe, paragraph] = await Promise.all([
								changeBars(sharedPage).first().boundingBox(),
								edited.boundingBox(),
							]);
							if (!stripe || !paragraph) return Number.POSITIVE_INFINITY;
							return Math.abs(stripe.y + stripe.height / 2 - (paragraph.y + paragraph.height / 2));
						},
						{ message: "after switching, the bar sits at the edited paragraph" },
					)
					.toBeLessThan(4);
			}
			if (situation.id === "table-wide-inserted") {
				const viewport = sharedPage.viewportSize();
				// A table bleeds left only into the free space a wide screen leaves beside the article.
				await sharedPage.setViewportSize({ width: 2560, height: 1080 });
				try {
					await openSituation(catalogPage, sharedPage, catalogName, situation.id);
					// A scrolled table box starts left of what is shown; the scroller clips it.
					const edges = () =>
						article(sharedPage)
							.getByRole("table")
							.evaluate((table) => {
								const scroller = table.closest(".scrollableContent") ?? table;
								const text = table.closest(".ProseMirror")?.firstElementChild ?? table;
								return {
									table: Math.max(
										table.getBoundingClientRect().left,
										scroller.getBoundingClientRect().left,
									),
									text: text.getBoundingClientRect().left,
								};
							});
					const axisOffset = 16;
					await expect
						.poll(
							async () => {
								const { table, text } = await edges();
								return text - table;
							},
							{ message: "the table bleeds past the bar's usual place" },
						)
						.toBeGreaterThan(axisOffset);
					await expect
						.poll(
							async () => {
								const [bar, { table }] = await Promise.all([
									changeBars(sharedPage).first().boundingBox(),
									edges(),
								]);
								// The bar's box is a hover zone; the painted stripe is 3px around its centre.
								return bar ? table - (bar.x + bar.width / 2 + 1.5) : Number.NEGATIVE_INFINITY;
							},
							{ message: "the bar stays left of the table" },
						)
						.toBeGreaterThanOrEqual(-0.5);
				} finally {
					if (viewport) await sharedPage.setViewportSize(viewport);
				}
			}
			if (situation.id === "list-item-tail-and-item-deleted") {
				const markers = article(sharedPage).getByRole("button", { name: "Deleted", exact: true });
				await expect(markers, "touching deletions share one seam").toHaveCount(1);
				await toggleMarker(markers.first());
				// Deleted blocks keep their own tags, so only the collapse class tells whether they opened.
				await expect(article(sharedPage).locator(".diff-deleted-block")).toHaveCount(2);
				await expect(article(sharedPage).locator(".diff-deleted-block.diff-deleted-collapsed")).toHaveCount(0);
			}
			if (situation.id === "list-item-deleted-after-edit") {
				const marker = article(sharedPage)
					.getByRole("list")
					.getByRole("button", { name: "Deleted", exact: true });
				// The triangle and the stripe are pseudo-elements, so their boxes are read from computed styles.
				const triangleOf = (node: Element) =>
					node.getBoundingClientRect().top + Number.parseFloat(getComputedStyle(node, "::before").top);
				const editedBar = changeBars(sharedPage).first();
				await expect(editedBar).toBeVisible();
				const barBox = await editedBar.boundingBox();
				if (!barBox) throw new Error("the edited item has no bar");
				const triangleTop = await marker.evaluate(triangleOf);
				expect(triangleTop, "the triangle stays clear of the edited item's bar").toBeGreaterThanOrEqual(
					barBox.y + barBox.height - 0.5,
				);

				await toggleMarker(marker);
				await expect(marker).toHaveAttribute("aria-expanded", "true");
				await expect
					.poll(() =>
						marker.evaluate((node) => {
							const item = node.closest("li") as HTMLElement;
							const box = node.getBoundingClientRect();
							const triangle = getComputedStyle(node, "::before");
							const triangleBottom =
								box.top + Number.parseFloat(triangle.top) + Number.parseFloat(triangle.height);
							const itemBox = item.getBoundingClientRect();
							const stripe = getComputedStyle(item, "::after");
							const stripeTop = itemBox.top + Number.parseFloat(stripe.top);
							const stripeBottom = itemBox.bottom - Number.parseFloat(stripe.bottom);
							return {
								touchesTriangle: Math.abs(stripeTop - triangleBottom) <= 1,
								coversItem: itemBox.bottom - stripeBottom <= 1.5,
							};
						}),
					)
					.toEqual({ touchesTriangle: true, coversItem: true });
			}
			if (situation.id === "table-last-row-deleted") {
				// An indented table puts its scroller's clipping edge right of the marker axis.
				await sharedPage.addStyleTag({ content: ".ProseMirror .scrollableContent { margin-left: 120px; }" });
				const marker = article(sharedPage)
					.getByRole("table")
					.getByRole("button", { name: "Deleted", exact: true })
					.first();
				await toggleMarker(marker);
				await expect(marker).toHaveAttribute("aria-expanded", "true");
				await toggleMarker(marker);
				await expect(marker).toHaveAttribute("aria-expanded", "false");
				await expect
					.poll(() =>
						marker.evaluate((node) => {
							const box = node.getBoundingClientRect();
							const triangle = getComputedStyle(node, "::before");
							const x = box.left + Number.parseFloat(triangle.left) + 3;
							const y = box.top + Number.parseFloat(triangle.top) + 5.5;
							return node.contains(document.elementFromPoint(x, y));
						}),
					)
					.toBe(true);
			}
			if (situation.deletedForm === "seam") {
				const markers = await expandDeletions(sharedPage);
				expect(markers, "the deletion has a marker").toBeGreaterThan(0);
				const expanded = deletedContent(sharedPage);
				// Strip our own marker and tab titles: `hasText` would match them too.
				const ownText = () =>
					expanded.evaluateAll((nodes) =>
						nodes.map((node) => {
							const copy = node.cloneNode(true) as HTMLElement;
							copy.querySelectorAll(
								".diff-deleted-title, .diff-deleted-marker, .diff-deleted-restore",
							).forEach((extra) => extra.remove());
							return copy.textContent ?? "";
						}),
					);
				for (const change of situation.expected.filter((change) => change.type === "deleted")) {
					if (!change.text) continue;
					await expect
						.poll(async () => (await ownText()).some((text) => text.includes(change.text)), {
							timeout: 7_000,
						})
						.toBe(true);
				}
				// Empty atom wrappers and padding are not evidence that the old content rendered.
				const oldContent: Record<string, string[]> = {
					// The label comes from the UI, which is English in tests.
					"fragment-deleted": ["Fragment: frag", "Текст фрагмента."],
					"tabs-block-deleted": ["Первая", "Вторая", "Текст первой вкладки."],
					"alert-deleted": ["Важно", "Текст алерта."],
				};
				for (const text of oldContent[situation.id] ?? []) {
					await expect(expanded.getByText(text, { exact: true }).first()).toBeVisible();
				}
				if (situation.id === "md-block-deleted") {
					const rendered = expanded.locator(".focus-pointer-events").first();
					await expect(rendered).toBeVisible();
					await expect(rendered).not.toContainText("[db-table:");
				}
				if (situation.id === "tabs-block-deleted") {
					await expanded.getByText("Вторая", { exact: true }).first().click();
					await expect(expanded.getByText("Текст второй вкладки.", { exact: true }).first()).toBeVisible();
				}
				if (situation.id === "html-block-deleted") {
					await expect(expanded.getByTitle("embedded-html").first()).toBeVisible();
				}
				if (situation.expected.some((change) => change.node === "video")) {
					await expect(expanded.locator('[data-component="video"]').first()).toBeVisible();
				}
				if (situation.id === "video-file-deleted") {
					await expect(expanded.getByRole("button", { name: "Play", exact: true })).toBeVisible({
						timeout: 10_000,
					});
					await expect(expanded.getByText("File not found: clip.webm", { exact: true })).toHaveCount(0);
				}
				if (situation.id.startsWith("table-")) {
					const cellCounts = await article(sharedPage)
						.getByRole("table")
						.evaluateAll((tables) =>
							(tables as HTMLTableElement[])
								.flatMap((table) => [...table.rows])
								.filter((row) => row.textContent?.trim())
								.map((row) => row.cells.length),
						);
					expect(new Set(cellCounts).size, `cells per row: ${cellCounts.join(",")}`).toBe(1);
				}
			}
			if (situation.resource) {
				const expanded = deletedContent(sharedPage);
				const placeholder = resourceFailure(expanded);
				if (situation.id.endsWith("-missing")) {
					await expect(placeholder.first()).toBeVisible({ timeout: 10_000 });
				} else if (situation.id === "openapi-deleted") {
					await expect(placeholder).toHaveCount(0);
					await expect(expanded.getByText("/ping", { exact: true }).first()).toBeVisible();
				} else if (situation.id === "plantuml-deleted") {
					// Rendering is deferred until in viewport: without scrolling the raw source would pass the check.
					await expect(placeholder).toHaveCount(0);
					const diagram = expanded.locator('[data-qa="qa-diagram-data"]').first();
					await expect(diagram).toBeVisible({ timeout: 10_000 });
					await diagram.scrollIntoViewIfNeeded();
					const diagramState = () =>
						diagram.evaluate((node) => {
							if (node.querySelector('[role="alert"]')) return "error";
							const image = node.querySelector("img");
							if (image) return image.complete && image.naturalWidth > 0 ? "picture" : "loading";
							if (node.querySelector("svg")) return "picture";
							return (node.textContent ?? "").includes("@startuml") ? "source" : "empty";
						});
					await expect.poll(diagramState, { timeout: 20_000 }).toBe("picture");
					await expect(resourceFailure(diagram)).toHaveCount(0);
				} else if (situation.id === "mermaid-deleted") {
					await expect(placeholder).toHaveCount(0);
					for (const label of ["A", "B", "C"])
						await expect(expanded.getByText(label, { exact: true })).toBeVisible();
				} else if (situation.id === "drawio-deleted") {
					await expect(placeholder).toHaveCount(0);
					const preview = expanded.getByTestId("drawio").getByRole("img").first();
					await expect(preview).toBeVisible({ timeout: 10_000 });
					await expect
						.poll(() =>
							preview.evaluate((node) => {
								if (node instanceof HTMLImageElement) return node.complete && node.naturalWidth > 0;
								const svg = node.shadowRoot?.querySelector("svg") ?? node.querySelector("svg");
								const rect = svg?.getBoundingClientRect();
								return Boolean(rect && rect.width > 0 && rect.height > 0);
							}),
						)
						.toBe(true);
				} else {
					await expect(placeholder).toHaveCount(0);
					// An image with an empty alt has no role.
					const preview = expanded.locator("img").first();
					await expect(preview).toBeVisible({ timeout: 10_000 });
					await expect
						.poll(() =>
							preview.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0),
						)
						.toBe(true);
				}
			}
			if (situation.id === "table-column-deleted") {
				// Cells of a deleted column keep the cell role; the class is what marks them as old content.
				const deletedCells = article(sharedPage).locator("tr > td.diff-deleted-cell");
				await expect(deletedCells).toHaveCount(4);
				await expect(article(sharedPage).getByRole("cell").getByRole("cell")).toHaveCount(0);
				await expect(deletedCells.nth(1)).toHaveText("2 мертвы — фон левой и правой панели");
				const deletedText = deletedCells.getByText("Жива");
				await expect(deletedText).toBeHidden();
				const columnMarker = columnMarkers(sharedPage);
				await expect(columnMarker).toHaveCount(1);
				await columnMarker.click();
				await expect(columnMarker).toHaveAttribute("aria-expanded", "true");
				await expect(deletedText).toBeVisible();
				await columnMarker.click();
				await expect(columnMarker).toHaveAttribute("aria-expanded", "false");
				await expect(deletedText).toBeHidden();
				await expect(changeBars(sharedPage)).toHaveCount(0);
				const markerUnclipped = () =>
					columnMarker.evaluate((node) => {
						const box = node.getBoundingClientRect();
						return (
							document
								.elementFromPoint(box.left + box.width / 2, box.top + 4)
								?.closest('[role="button"]') === node
						);
					});
				await expect.poll(markerUnclipped).toBe(true);

				await hoverUntilDiscard(sharedPage, columnMarker);
				await discard(sharedPage).click();
				await expect(deletedCells).toHaveCount(0);
				await expect(article(sharedPage).getByRole("cell", { name: "Жива" })).toBeVisible();
			}
			if (situation.id === "table-column-deleted-with-edit") {
				const table = article(sharedPage).getByRole("table");
				const deletedCells = table.locator("tr > td.diff-deleted-cell");
				await expect(deletedCells).toHaveCount(8);
				await expect(table.getByRole("cell").getByRole("cell")).toHaveCount(0);
				await expect(columnMarkers(sharedPage)).toHaveCount(1);

				const editedCell = table.getByRole("row").nth(1).locator("td:not(.diff-deleted-cell)").first();
				await expect(editedCell.getByRole("insertion")).toHaveText("dsad");
				await expect(editedCell).toHaveText("~2 месdsad.");
				const lastColumn = () =>
					table
						.getByRole("row")
						.first()
						.getByRole("cell")
						.last()
						.evaluate((cell) => Math.round(cell.getBoundingClientRect().width));
				await expect.poll(lastColumn).toBe(215);

				await hoverUntilDiscard(sharedPage, columnMarkers(sharedPage));
				await discard(sharedPage).click();
				await expect(deletedCells).toHaveCount(0);
				await expect(table.getByRole("cell", { name: "Срок внедрения" })).toBeVisible();
				await expect(table.getByRole("cell", { name: /dsad/ })).toBeVisible();
				await expect.poll(lastColumn).toBe(215);
			}
			if (situation.id === "table-row-and-column-deleted") {
				// Where a deleted row crosses a deleted column is visible only through these classes.
				const rowCell = article(sharedPage).locator("tr.diff-deleted-block > td.diff-deleted-column-cell");
				await expect(rowCell).toHaveCount(1);
				await expect(rowCell).toHaveClass(/diff-deleted-cell-collapsed/);
				await expect(rowCell.getByRole("paragraph", { includeHidden: true })).toBeHidden();

				await hoverUntilDiscard(
					sharedPage,
					article(sharedPage).getByRole("table").getByRole("img", { name: "Deleted", exact: true }).first(),
				);
				await discard(sharedPage).click();

				await expect(
					article(sharedPage).getByRole("table").getByRole("button", { name: "Deleted", exact: true }),
				).toHaveCount(0);
				const realCells = () =>
					article(sharedPage)
						.getByRole("table")
						.evaluateAll((tables) =>
							(tables as HTMLTableElement[])
								.flatMap((table) => [...table.tBodies].flatMap((body) => [...body.rows]))
								.map(
									(row) =>
										[...row.cells].filter((cell) => !cell.classList.contains("ProseMirror-widget"))
											.length,
								),
						);
				await expect.poll(realCells).toEqual([2, 2, 2, 2]);
				await expect(article(sharedPage).getByRole("table").locator(".diff-inline-deleted")).toHaveCount(0);
				await expect(columnMarkers(sharedPage)).toHaveCount(1);
			}
			if (situation.id === "deleted-paragraph") {
				const viewport = sharedPage.viewportSize();
				await sharedPage.setViewportSize({ width: 375, height: 800 });
				await sharedPage.reload();
				const panel = diffPanel(sharedPage);
				await expect(panel).toBeVisible({ timeout: 30_000 });
				await expect
					.poll(async () => (await panel.boundingBox())?.width ?? 0, {
						message: "the navigation panel does not stretch on mobile",
					})
					.toBeLessThan(375 * 0.7);
				const counter = changeCounter(sharedPage);
				await expect.poll(async () => (await counter.boundingBox())?.height ?? 0).toBeLessThan(24);
				if (viewport) await sharedPage.setViewportSize(viewport);
			}
			if (situation.id.startsWith("nested-list-item-word-")) {
				// Inner item only: in the outer one "пункт" precedes the widget.
				const item = article(sharedPage)
					.getByRole("listitem")
					.getByRole("listitem")
					.filter({ hasText: "исправлен" })
					.first();
				await expect
					.poll(() =>
						item.evaluate((element) => {
							const deleted = element.querySelector(".diff-inline-deleted");
							const removed = deleted?.textContent?.trim() ?? "";
							const text = element.textContent ?? "";
							return removed === "Вложенный" && text.indexOf(removed) < text.indexOf("пункт");
						}),
					)
					.toBe(true);
			}
			const popover = sharedPage.getByRole("dialog");
			// Hover the bar's left edge: `hover()` aims at the wider container's center. Re-enter on every
			// attempt: a re-rendered bar gets no `mouseenter` under a still cursor.
			const openPopover = async () => {
				const bar = changeBars(sharedPage).first();
				await expect(bar).toBeVisible({ timeout: 10_000 });
				await expect
					.poll(
						async () => {
							await sharedPage.mouse.move(2, 2);
							const box = await bar.boundingBox();
							if (!box) return 0;
							await sharedPage.mouse.move(box.x + 1, box.y + box.height / 2);
							await popover
								.first()
								.waitFor({ state: "visible", timeout: 1_000 })
								.catch(() => undefined);
							return popover.count();
						},
						{ timeout: 20_000 },
					)
					.toBeGreaterThan(0);
				return popover;
			};
			const attrs = (popover: Locator) => popover.getByRole("region", { name: "Attributes changed" });
			// Rebuilds each value as `same[-removed]{+added}`; a value is the parent of its del/ins parts.
			const attrValues = (popover: Locator) =>
				attrs(popover).evaluate((section) => {
					const values = new Set([...section.querySelectorAll("del, ins")].map((part) => part.parentElement));
					return [...values].map((value) =>
						[...(value?.children ?? [])]
							.map((part) => {
								const text = part.textContent ?? "";
								if (part.tagName === "DEL") return `[-${text}]`;
								if (part.tagName === "INS") return `{+${text}}`;
								return text;
							})
							.join(""),
					);
				});
			if (situation.id === "link-href-changed") {
				const link = changedLinks(sharedPage);
				await expect(link).toHaveCount(1);
				await expect(link).toHaveAttribute("title", /https:\/\/a\.test[\s\S]*https:\/\/b\.test/);
				const popover = await openPopover();
				await expect.poll(() => attrValues(popover)).toEqual(["https://[-a]{+b}.test"]);
			}
			if (situation.id === "two-links-href-changed") {
				const links = changedLinks(sharedPage);
				await expect(links).toHaveCount(2);
				await expect(links.nth(0)).toHaveAttribute(
					"title",
					/https:\/\/a\.test\/guide\n[\s\S]*https:\/\/a\.test\/guide-v2/,
				);
				await expect(links.nth(1)).toHaveAttribute(
					"title",
					/https:\/\/b\.test\/ref\n[\s\S]*https:\/\/b\.test\/ref-v2/,
				);
			}
			if (situation.id === "link-text-and-href-changed") {
				await expect(changedLinks(sharedPage)).toHaveCount(0);
				const popover = await openPopover();
				await expect(attrs(popover)).toBeVisible();
				await expect
					.poll(() => attrValues(popover))
					.toEqual(["https://a.test/[-old]{+new}", "https://b.test/[-old]{+new}"]);
				await expect(popover.getByRole("region", { name: "Links removed" })).toHaveCount(0);
				await expect(popover.getByRole("region", { name: "Links added" })).toHaveCount(0);
			}
			if (situation.id === "code-block-language-changed") {
				const popover = await openPopover();
				await expect.poll(async () => (await attrValues(popover)).join()).toContain("{+1C}");
			}
			if (situation.id === "heading-level-changed") {
				const popover = await openPopover();
				await expect
					.poll(async () => (await attrValues(popover)).join())
					.toMatch(/(level|уровень) \[-2\]\{\+3\}/);
			}
			if (situation.id === "image-replaced") {
				const popover = await openPopover();
				await expect(attrs(popover)).toContainText(/image|картинка/);
			}
			if (situation.id === "inline-word-edit") {
				const popover = await openPopover();
				await expect(attrs(popover)).toHaveCount(0);
			}
			if (situation.id === "tab-deleted") {
				const chip = article(sharedPage).getByTitle("Tab deleted");
				await expect(chip).toHaveText("Вторая");
				await expect(article(sharedPage).getByText("Текст второй вкладки.")).toBeHidden();
				await chip.click();
				await expect(article(sharedPage).getByText("Текст второй вкладки.")).toBeVisible();
			}
			if (situation.id === "nested-image-replaced") {
				const popover = await openPopover();
				await expect(resourceFailure(popover)).toHaveCount(0);
				await expect(popover.getByRole("listitem").first()).toContainText("Первая");
				await expect(popover.getByText(/failed to (display|render)|не удалось/i)).toHaveCount(0);
				// An image with an empty alt has no role.
				const previousImage = popover.locator("img").first();
				await expect
					.poll(
						() =>
							previousImage.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0),
						{
							timeout: 10_000,
						},
					)
					.toBe(true);
			}
			if (situation.id === "nested-image-replaced-missing") {
				const popover = await openPopover();
				await expect(popover.getByRole("listitem").first()).toContainText("Первая");
				await expect(resourceFailure(popover)).toContainText(/failed to (display|render)|не удалось/i);
			}
			if (situation.id === "table-cell-rewritten") {
				const bars = changeBars(sharedPage);
				await expect(bars).toHaveCount(2);
				const painted = await bars.evaluateAll((nodes) => {
					const resolve = (token: string) => {
						const probe = document.createElement("span");
						probe.style.color = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
						document.body.appendChild(probe);
						const value = getComputedStyle(probe).color;
						probe.remove();
						return value;
					};
					const painted = (node: Element) =>
						Array.from(node.querySelectorAll("*"))
							.map((child) => getComputedStyle(child).backgroundColor)
							.find((color) => color !== "rgba(0, 0, 0, 0)" && color !== "transparent") ?? "";
					return {
						colors: nodes.map(painted),
						modified: resolve("--color-status-modified"),
						added: resolve("--color-status-new"),
					};
				});
				expect(painted.colors).toContain(painted.modified);
				expect(painted.colors).toContain(painted.added);
			}
			if (situation.id === "inline-md-edited" || situation.id === "inline-md-component-edited") {
				const changed = article(sharedPage).getByTitle(/^Was: /);
				await expect(changed).toHaveCount(1);
				await expect(changed).toHaveAttribute("title", /\[kbd:Ctrl\+Z\]/);
				const frame = await changed.evaluate((node) => {
					const probe = document.createElement("span");
					probe.style.color = getComputedStyle(document.documentElement)
						.getPropertyValue("--color-status-modified")
						.trim();
					document.body.appendChild(probe);
					const modified = getComputedStyle(probe).color;
					probe.remove();
					const style = getComputedStyle(node);
					return {
						style: style.outlineStyle,
						width: parseFloat(style.outlineWidth),
						matches: style.outlineColor === modified,
					};
				});
				expect(frame.style).toBe("solid");
				expect(frame.width).toBeGreaterThan(0);
				expect(frame.matches).toBe(true);
			}
			if (situation.id === "inline-md-two-components") {
				await expect(article(sharedPage).getByTitle(/^Was: /)).toHaveCount(0);
			}
		});
	}
});
