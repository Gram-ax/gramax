import { expect, type Locator, type Page } from "@playwright/test";
import { nextTempRepoName } from "@utils/gitlab";
import { dropFocus } from "@utils/snapshot";
import { gitTest as test } from "@web/fixtures/git.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import {
	changeBars,
	changeCounter,
	columnAxis,
	deletedMarkers,
	diffPanel,
	seamIsDrawn,
	toggleMarker,
} from "@web/utils/diffSeam";
import { hookCatalogPage } from "@web/utils/hookPages";
import { openSituation, situationCatalog } from "./situationCatalog";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

let catalogName: string;
const softExpect = expect.configure({ soft: true });

const openCase = (catalogPage: CatalogPage, page: Page, id: string) =>
	openSituation(catalogPage, page, catalogName, id);

const article = (page: Page) => page.getByTestId("article-editor");
const movedFrom = (page: Page) => page.getByRole("button", { name: /moved (up|down) from here/i });
const movedTo = (page: Page) => page.getByRole("button", { name: /came here from (above|below)/i });
const deletedText = (page: Page) => page.getByRole("button", { name: "Deleted text" });

// Inline highlights are plain decoration spans with no role: the class is the mark itself.
const inlineMarks = (page: Page) =>
	// biome-ignore lint/plugin: diff decorations are visual spans without accessible names
	article(page).locator(".diff-inline-inserted, .diff-inline-deleted, .diff-inline-replaced");

// getPropertyValue returns the raw token text, not the resolved color; resolve it via a probe element.
const paintedWith = (bar: Locator, token: string) =>
	bar.evaluate((node, token) => {
		const probe = document.createElement("span");
		probe.style.color = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
		document.body.appendChild(probe);
		const expected = getComputedStyle(probe).color;
		probe.remove();
		const painted = [...node.querySelectorAll("*")].find(
			(child) => getComputedStyle(child).backgroundColor !== "rgba(0, 0, 0, 0)",
		);
		return painted ? getComputedStyle(painted).backgroundColor === expected : null;
	}, token);

const arrowOffCenter = (page: Page) =>
	movedTo(page).evaluate((marker) => {
		const block = marker.classList.contains("diff-moved-up")
			? marker.previousElementSibling
			: marker.nextElementSibling;
		const paths = [...marker.querySelectorAll("path")].map((path) => path.getBoundingClientRect());
		if (!block || !paths.length) return Number.NaN;
		const top = Math.min(...paths.map((box) => box.top));
		const bottom = Math.max(...paths.map((box) => box.bottom));
		const box = block.getBoundingClientRect();
		return Math.abs((top + bottom) / 2 - (box.top + box.height / 2));
	});

const whileNarrow = async (page: Page, check: () => Promise<void>) => {
	const viewport = page.viewportSize() ?? { width: 1280, height: 720 };
	await page.setViewportSize({ width: viewport.width - 300, height: viewport.height });
	await check();
	await page.setViewportSize(viewport);
};

// The marks are shot with the text they sit beside: where a bar, a triangle or an arrow stands
// against the column is what the picture holds. The space between the navigation and the right panel,
// not the editor: an element shot clips to its box, and the marks stand left of the text column. Not the
// whole page either: the navigation shows the catalog's name, which is the run's own.
const shootMarks = async (page: Page, name: string, maxDiffPixels = 0) => {
	await page.mouse.move(0, 0);
	await dropFocus(page);
	// Soft: one differing case still leaves the rest of the list compared and reported.
	// biome-ignore lint/plugin: screenshot includes diff markers outside the accessible editor region
	await expect.soft(page.locator(".article-content-wrapper")).toHaveScreenshot(name, { maxDiffPixels });
};

// What says a case is drawn, per sign: a collapsed deletion marker has no height, so Playwright calls
// it hidden, and only the hit test at its triangle shows the seam.
const barShown = (page: Page) => () => expect(changeBars(page).first()).toBeVisible();
const seamShown = (page: Page) => () => expect.poll(() => seamIsDrawn(page)).toBe(true);
const arrowShown = (page: Page) => () => expect(movedTo(page)).toHaveCount(1);

const deletedHeight = (marker: Locator) =>
	marker.evaluate((node) => {
		const block = node.closest(".diff-deleted-block");
		return block ? Math.round(block.getBoundingClientRect().height) : -1;
	});

test.describe("change marks", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		const tempRepoName = nextTempRepoName(testInfo.workerIndex);
		test.setTimeout(600_000);
		catalogName = await situationCatalog(catalogPage, sharedPage, tempRepoName);
	});

	test("change marks are drawn, open and fold back for every kind of change", async ({ catalogPage, sharedPage }) => {
		// 3 × 98.1 s, the medians of the 10 tests merged here, rounded up to 30 s
		test.setTimeout(300_000);
		await test.step("a word edit is highlighted inline next to a modified bar", async () => {
			await openCase(catalogPage, sharedPage, "inline-word-edit");
			await expect.soft(inlineMarks(sharedPage).first()).toBeAttached();
			await expect.soft(deletedText(sharedPage)).toHaveCount(0);
			await softExpect
				.poll(() => paintedWith(changeBars(sharedPage).first(), "--color-status-modified"))
				.toBe(true);
		});

		await test.step("a deleted paragraph draws a seam that hides once expanded", async () => {
			await openCase(catalogPage, sharedPage, "deleted-paragraph");
			const marker = deletedMarkers(sharedPage);
			await expect(marker).toHaveCount(1);
			const seam = () =>
				marker.evaluate((node) => {
					const style = getComputedStyle(node, "::after");
					return { opacity: style.opacity, width: Number.parseFloat(style.width) };
				});
			await softExpect.poll(async () => (await seam()).opacity).toBe("1");
			expect.soft((await seam()).width).toBeGreaterThan(100);
			await toggleMarker(marker);
			await expect(marker).toHaveAttribute("aria-expanded", "true");
			await softExpect.poll(async () => (await seam()).opacity).toBe("0");
		});

		await test.step("a rewritten sentence collapses its deleted text into a toggle", async () => {
			await openCase(catalogPage, sharedPage, "rewritten-sentence");
			const chip = deletedText(sharedPage);
			await expect(chip).toHaveCount(1);
			await expect(chip).toHaveAttribute("aria-expanded", "false");
			await toggleMarker(chip);
			await expect(chip).toHaveAttribute("aria-expanded", "true");
			await chip.click();
			await expect.soft(chip).toHaveAttribute("aria-expanded", "false");
		});

		await test.step("the navigation panel stays put on scroll and steps to the change", async () => {
			await openCase(catalogPage, sharedPage, "long-article-one-edit");
			const panel = diffPanel(sharedPage);
			await expect.soft(changeCounter(sharedPage)).toHaveText("– / 1");
			const panelTop = async () => (await panel.boundingBox())?.y;
			const articleTop = async () => (await article(sharedPage).boundingBox())?.y ?? 0;
			const topBefore = await panelTop();
			const articleBefore = await articleTop();

			await article(sharedPage).hover();
			await sharedPage.mouse.wheel(0, 5000);
			await softExpect.poll(articleTop).toBeLessThan(articleBefore);
			expect.soft(await panelTop()).toBe(topBefore);
			await sharedPage.mouse.wheel(0, -5000);
			await softExpect.poll(articleTop).toBe(articleBefore);

			// Bars are debounced while the counter is not: wait for the bar before navigating.
			const bar = changeBars(sharedPage);
			await expect(bar).toHaveCount(1);
			await panel.getByRole("button", { name: "Next change" }).click();
			await expect.soft(changeCounter(sharedPage)).toHaveText("1 / 1");
			// The target is outlined for 1.2s only, so it is checked right after the click.
			await softExpect
				.poll(() =>
					bar.evaluate((node) => {
						const marker = node.querySelector("[data-diff-marker]") ?? node;
						return getComputedStyle(marker).outlineStyle;
					}),
				)
				.toBe("solid");
		});

		await test.step("moved block markers point at each other", async () => {
			await openCase(catalogPage, sharedPage, "moved-block");
			await expect(movedTo(sharedPage)).toHaveCount(1);
			await expect(movedFrom(sharedPage)).toHaveCount(1);
			await softExpect.poll(() => arrowOffCenter(sharedPage)).toBeLessThanOrEqual(2);

			// The jump target is marked only by a short-lived highlight class and its animation.
			await toggleMarker(movedTo(sharedPage));
			await expect.soft(movedFrom(sharedPage)).toHaveClass(/diff-moved-target/);
			await softExpect
				.poll(() =>
					movedFrom(sharedPage).evaluate((marker) =>
						document.getAnimations().some((animation) => {
							const target = (animation.effect as KeyframeEffect | null)?.target as Element | null;
							return !!target && marker.contains(target);
						}),
					),
				)
				.toBe(true);
			await expect(movedFrom(sharedPage)).not.toHaveClass(/diff-moved-target/, { timeout: 5000 });

			const fromMarker = await movedFrom(sharedPage).boundingBox();
			const axis = await columnAxis(movedFrom(sharedPage));
			await sharedPage.mouse.click((fromMarker?.x ?? 0) + axis, (fromMarker?.y ?? 0) - 5);
			await expect.soft(movedTo(sharedPage)).toHaveClass(/diff-moved-target/);
			// A zero-width widget never intersects the viewport, so its box is compared directly.
			await softExpect
				.poll(() =>
					movedTo(sharedPage).evaluate((marker) => {
						const { top, bottom } = marker.getBoundingClientRect();
						return top >= -40 && bottom <= window.innerHeight;
					}),
				)
				.toBe(true);

			await openCase(catalogPage, sharedPage, "moved-block-down");
			await softExpect.poll(() => arrowOffCenter(sharedPage)).toBeLessThanOrEqual(2);
			await toggleMarker(movedTo(sharedPage));
			await expect.soft(movedFrom(sharedPage)).toHaveClass(/diff-moved-target/);
		});

		await test.step("the seam zone toggles a deletion and passes clicks below it to the text", async () => {
			await openCase(catalogPage, sharedPage, "deleted-paragraph");
			const marker = deletedMarkers(sharedPage);
			await expect(marker).toHaveCount(1);
			const box = await marker.boundingBox();
			const zoneY = (box?.y ?? 0) - 6;
			const midX = (box?.x ?? 0) + (box?.width ?? 0) / 2;
			await sharedPage.mouse.click(midX, zoneY);
			await expect(marker).toHaveAttribute("aria-expanded", "true");

			const expandedBox = await marker.boundingBox();
			await sharedPage.mouse.click((expandedBox?.x ?? 0) + (await columnAxis(marker)), (expandedBox?.y ?? 0) - 5);
			await expect(marker).toHaveAttribute("aria-expanded", "false");

			const zoneBottom = await marker.evaluate((node) => {
				const style = getComputedStyle(node, "::after");
				return (
					node.getBoundingClientRect().top + Number.parseFloat(style.top) + Number.parseFloat(style.height)
				);
			});
			await sharedPage.mouse.click(midX, zoneBottom + 1);
			await expect(marker).toHaveAttribute("aria-expanded", "false");
			// 1px below the zone is the gap between paragraphs; browser and ProseMirror disagree on
			// which neighbour gets the caret, so both sides of the seam are accepted.
			expect
				.soft(
					await marker.evaluate((node) => {
						const selection = document.getSelection();
						const anchor = selection?.anchorNode;
						const element =
							anchor?.nodeType === Node.ELEMENT_NODE ? (anchor as Element) : anchor?.parentElement;
						const caretBlock = element?.closest(".ProseMirror > *");
						if (!caretBlock) return "caret outside the editor";
						const deleted = node.closest(".ProseMirror > *");
						if (!deleted) return "collapsed deletion not found";
						if (![deleted.previousElementSibling, deleted.nextElementSibling].includes(caretBlock))
							return `caret in "${caretBlock.textContent?.slice(0, 24)}"`;
						const offset = selection?.anchorOffset ?? -1;
						if (caretBlock === deleted.nextElementSibling)
							return offset === 0 ? "at the seam" : `offset ${offset} in the next block`;
						const anchorLength =
							anchor?.nodeType === Node.TEXT_NODE ? (anchor.textContent ?? "").length : -1;
						return offset === anchorLength
							? "at the seam"
							: `offset ${offset} of ${anchorLength} in the previous block`;
					}),
				)
				.toBe("at the seam");
			expect.soft(await article(sharedPage).evaluate((node) => node.contains(document.activeElement))).toBe(true);
		});

		await test.step("a deleted table row expands from its triangle", async () => {
			await openCase(catalogPage, sharedPage, "table-row-deleted");
			const rowMarker = sharedPage.getByRole("table").getByRole("button", { name: "Deleted", exact: true });
			await expect(rowMarker).toHaveCount(1);
			const triangle = await rowMarker.evaluate((marker) => {
				const box = marker.getBoundingClientRect();
				return {
					x: box.left + Number.parseFloat(getComputedStyle(marker).getPropertyValue("--diff-column-axis")),
					y: box.top - 5.5,
				};
			});
			await sharedPage.mouse.move(triangle.x + 40, triangle.y + 30);
			await sharedPage.mouse.move(triangle.x, triangle.y, { steps: 5 });
			await sharedPage.mouse.down();
			await sharedPage.mouse.up();
			await expect.soft(rowMarker).toHaveAttribute("aria-expanded", "true");
		});

		await test.step("only-changes mode folds unchanged paragraphs", async () => {
			await openCase(catalogPage, sharedPage, "long-article-one-edit");
			const unchanged = article(sharedPage)
				.getByRole("paragraph")
				.filter({ hasText: "Маршрут строится из точек посещения" });
			const label = article(sharedPage).getByText(/^unchanged: \d+ blocks?$/);
			await expect(unchanged).toBeVisible();

			await sharedPage.getByLabel("Only changes: collapse paragraphs without edits").click();
			await expect.soft(label.first()).toBeVisible();
			await expect.soft(unchanged).toBeHidden();

			await sharedPage.getByLabel("Show the whole article").click();
			await expect.soft(label).toHaveCount(0);
			await expect.soft(unchanged).toBeVisible();
		});

		await test.step("a changed link address paints a modified bar", async () => {
			await openCase(catalogPage, sharedPage, "link-href-changed");
			await expect.soft(changeBars(sharedPage).first()).toBeVisible();
			await softExpect
				.poll(() => paintedWith(changeBars(sharedPage).first(), "--color-status-modified"))
				.toBe(true);
		});

		await test.step("a deleted video and tabs block open to full height and fold back", async () => {
			for (const id of ["video-deleted", "tabs-block-deleted"]) {
				await openCase(catalogPage, sharedPage, id);
				const collapsed = deletedMarkers(sharedPage).first();
				await expect(collapsed).toBeAttached();
				await softExpect.poll(() => deletedHeight(collapsed), { message: id }).toBe(0);

				const collapsedBox = await collapsed.boundingBox();
				const seamX = (collapsedBox?.x ?? 0) + (collapsedBox?.width ?? 0) / 2;
				await sharedPage.mouse.click(seamX, (collapsedBox?.y ?? 0) - 6);
				await expect(collapsed).toHaveAttribute("aria-expanded", "true");
				await softExpect.poll(() => deletedHeight(collapsed), { message: id }).toBeGreaterThan(10);

				const openedBox = await collapsed.boundingBox();
				await sharedPage.mouse.click(
					(openedBox?.x ?? 0) + (await columnAxis(collapsed)),
					(openedBox?.y ?? 0) - 5,
				);
				await expect.soft(collapsed).toHaveAttribute("aria-expanded", "false");
				await softExpect.poll(() => deletedHeight(collapsed), { message: id }).toBe(0);
			}
		});
	});

	test("bars, triangles and arrows share one axis", async ({ catalogPage, sharedPage }) => {
		test.setTimeout(180_000);
		const cases: [string, () => Promise<void>][] = [
			["inline-word-edit", barShown(sharedPage)],
			["deleted-paragraph", seamShown(sharedPage)],
			["moved-block", arrowShown(sharedPage)],
			["nested-list-item", barShown(sharedPage)],
			["table-cell-edited", barShown(sharedPage)],
		];
		for (const [id, drawn] of cases) {
			await openCase(catalogPage, sharedPage, id);
			await drawn();
			await shootMarks(sharedPage, `marks-${id}.png`);
		}
	});

	test("marks keep their offset from the text in a narrow window", async ({ catalogPage, sharedPage }) => {
		test.setTimeout(180_000);
		const cases: [string, () => Promise<void>][] = [
			["deleted-with-edit", seamShown(sharedPage)],
			["moved-block", arrowShown(sharedPage)],
			["nested-list-item", barShown(sharedPage)],
		];
		for (const [id, drawn] of cases) {
			await openCase(catalogPage, sharedPage, id);
			await drawn();
			// The header's ellipsis differs by 8 anti-aliased pixels in CI; marker shifts affect far more.
			await whileNarrow(sharedPage, () => shootMarks(sharedPage, `marks-narrow-${id}.png`, 20));
		}
	});
});
