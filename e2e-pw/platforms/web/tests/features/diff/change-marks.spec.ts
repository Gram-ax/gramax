import { expect, type Locator, type Page } from "@playwright/test";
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
import { openSituation, situationCatalog } from "./situationCatalog";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

let catalogName: string;

const openCase = (catalogPage: CatalogPage, page: Page, id: string) =>
	openSituation(catalogPage, page, catalogName, id);

const article = (page: Page) => page.getByTestId("article-editor");
const movedFrom = (page: Page) => page.getByRole("button", { name: /moved (up|down) from here/i });
const movedTo = (page: Page) => page.getByRole("button", { name: /came here from (above|below)/i });
const deletedText = (page: Page) => page.getByRole("button", { name: "Deleted text" });

// Inline highlights are plain decoration spans with no role: the class is the mark itself.
const inlineMarks = (page: Page) =>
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

type Sign = "bar" | "triangle" | "arrow";

// Geometry is the subject here: the offsets below are hand-tuned against the drawn shapes.
const signCenter: Record<Sign, (page: Page) => Promise<number>> = {
	bar: async (page) => ((await changeBars(page).first().boundingBox())?.x ?? Number.NaN) + 1.5,
	triangle: (page) =>
		deletedMarkers(page)
			.first()
			.evaluate(
				(marker) =>
					marker.getBoundingClientRect().left +
					Number.parseFloat(getComputedStyle(marker, "::before").left) +
					4,
			),
	arrow: (page) =>
		movedTo(page).evaluate(
			(marker) => (marker.querySelector("svg")?.getBoundingClientRect().left ?? Number.NaN) + 13.6,
		),
};

const textLeft = (page: Page) =>
	article(page).evaluate(
		(node) => node.querySelector(".ProseMirror > *")?.getBoundingClientRect().left ?? Number.NaN,
	);

const offsetOf = async (page: Page, sign: Sign) => (await signCenter[sign](page)) - (await textLeft(page));

// Restoring the width animates the article padding (300ms), so wait until the offset stops moving.
const settledOffset = async (page: Page, sign: Sign) => {
	let previous = Number.NaN;
	let current = Number.NaN;
	await expect
		.poll(
			async () => {
				previous = current;
				current = await offsetOf(page, sign);
				return Math.abs(current - previous) < 0.01;
			},
			{ intervals: [500] },
		)
		.toBe(true);
	return current;
};

const whileNarrow = async (page: Page, check: () => Promise<void>) => {
	const viewport = page.viewportSize() ?? { width: 1280, height: 720 };
	await page.setViewportSize({ width: viewport.width - 300, height: viewport.height });
	await check();
	await page.setViewportSize(viewport);
};

// Resizing animates the article padding, so the offset is polled until the transition ends.
const keepsOffset = (page: Page, sign: Sign, wide: number) =>
	expect.poll(async () => Math.abs((await offsetOf(page, sign)) - wide)).toBeLessThanOrEqual(1);

const deletedHeight = (marker: Locator) =>
	marker.evaluate((node) => {
		const block = node.closest(".diff-deleted-block");
		return block ? Math.round(block.getBoundingClientRect().height) : -1;
	});

test.describe("change marks", () => {
	test("prepares the situation catalog", async ({ catalogPage, sharedPage, tempRepoName }) => {
		test.setTimeout(600_000);
		catalogName = await situationCatalog(catalogPage, sharedPage, tempRepoName);
	});

	test("a word edit is highlighted inline next to a modified bar", async ({ catalogPage, sharedPage }) => {
		test.setTimeout(120_000);
		await openCase(catalogPage, sharedPage, "inline-word-edit");
		await expect(inlineMarks(sharedPage).first()).toBeAttached();
		await expect(deletedText(sharedPage)).toHaveCount(0);
		await expect.poll(() => paintedWith(changeBars(sharedPage).first(), "--color-status-modified")).toBe(true);
	});

	test("a rewritten sentence collapses its deleted text into a toggle", async ({ catalogPage, sharedPage }) => {
		test.setTimeout(120_000);
		await openCase(catalogPage, sharedPage, "rewritten-sentence");
		const chip = deletedText(sharedPage);
		await expect(chip).toHaveCount(1);
		await expect(chip).toHaveAttribute("aria-expanded", "false");
		await toggleMarker(chip);
		await expect(chip).toHaveAttribute("aria-expanded", "true");
		await chip.click();
		await expect(chip).toHaveAttribute("aria-expanded", "false");
	});

	test("a deleted paragraph draws a seam that hides once expanded", async ({ catalogPage, sharedPage }) => {
		test.setTimeout(120_000);
		await openCase(catalogPage, sharedPage, "deleted-paragraph");
		const marker = deletedMarkers(sharedPage);
		const seam = () =>
			marker.evaluate((node) => {
				const style = getComputedStyle(node, "::after");
				return { opacity: style.opacity, width: Number.parseFloat(style.width) };
			});
		await expect.poll(async () => (await seam()).opacity).toBe("1");
		expect((await seam()).width).toBeGreaterThan(100);
		await toggleMarker(marker);
		await expect(marker).toHaveAttribute("aria-expanded", "true");
		await expect.poll(async () => (await seam()).opacity).toBe("0");
	});

	test("moved block markers point at each other", async ({ catalogPage, sharedPage }) => {
		test.setTimeout(120_000);
		await openCase(catalogPage, sharedPage, "moved-block");
		await expect(movedTo(sharedPage)).toHaveCount(1);
		await expect(movedFrom(sharedPage)).toHaveCount(1);
		await expect.poll(() => arrowOffCenter(sharedPage)).toBeLessThanOrEqual(2);

		// The jump target is marked only by a short-lived highlight class and its animation.
		await toggleMarker(movedTo(sharedPage));
		await expect(movedFrom(sharedPage)).toHaveClass(/diff-moved-target/);
		await expect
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
		await expect(movedTo(sharedPage)).toHaveClass(/diff-moved-target/);
		// A zero-width widget never intersects the viewport, so its box is compared directly.
		await expect
			.poll(() =>
				movedTo(sharedPage).evaluate((marker) => {
					const { top, bottom } = marker.getBoundingClientRect();
					return top >= -40 && bottom <= window.innerHeight;
				}),
			)
			.toBe(true);

		await openCase(catalogPage, sharedPage, "moved-block-down");
		await expect.poll(() => arrowOffCenter(sharedPage)).toBeLessThanOrEqual(2);
		await toggleMarker(movedTo(sharedPage));
		await expect(movedFrom(sharedPage)).toHaveClass(/diff-moved-target/);
	});

	test("a deleted table row expands from its triangle", async ({ catalogPage, sharedPage }) => {
		test.setTimeout(120_000);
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
		await expect(rowMarker).toHaveAttribute("aria-expanded", "true");
	});

	test("the navigation panel stays put on scroll and steps to the change", async ({ catalogPage, sharedPage }) => {
		test.setTimeout(120_000);
		await openCase(catalogPage, sharedPage, "long-article-one-edit");
		const panel = diffPanel(sharedPage);
		await expect(changeCounter(sharedPage)).toHaveText("– / 1");
		const panelTop = async () => (await panel.boundingBox())?.y;
		const articleTop = async () => (await article(sharedPage).boundingBox())?.y ?? 0;
		const topBefore = await panelTop();
		const articleBefore = await articleTop();

		await article(sharedPage).hover();
		await sharedPage.mouse.wheel(0, 5000);
		await expect.poll(articleTop).toBeLessThan(articleBefore);
		expect(await panelTop()).toBe(topBefore);
		await sharedPage.mouse.wheel(0, -5000);
		await expect.poll(articleTop).toBe(articleBefore);

		// Bars are debounced while the counter is not: wait for the bar before navigating.
		const bar = changeBars(sharedPage);
		await expect(bar).toHaveCount(1);
		await panel.getByRole("button", { name: "Next change" }).click();
		await expect(changeCounter(sharedPage)).toHaveText("1 / 1");
		// The target is outlined for 1.2s only, so it is checked right after the click.
		await expect
			.poll(() => bar.evaluate((node) => getComputedStyle(node.firstElementChild ?? node).outlineStyle))
			.toBe("solid");
	});

	test("only-changes mode folds unchanged paragraphs", async ({ catalogPage, sharedPage }) => {
		test.setTimeout(120_000);
		await openCase(catalogPage, sharedPage, "long-article-one-edit");
		const unchanged = article(sharedPage)
			.getByRole("paragraph")
			.filter({ hasText: "Маршрут строится из точек посещения" });
		const label = article(sharedPage).getByText(/^unchanged: \d+ blocks?$/);
		await expect(unchanged).toBeVisible();

		await sharedPage.getByLabel("Only changes: collapse paragraphs without edits").click();
		await expect(label.first()).toBeVisible();
		await expect(unchanged).toBeHidden();

		await sharedPage.getByLabel("Show the whole article").click();
		await expect(label).toHaveCount(0);
		await expect(unchanged).toBeVisible();
	});

	test("a changed link address paints a modified bar", async ({ catalogPage, sharedPage }) => {
		test.setTimeout(120_000);
		await openCase(catalogPage, sharedPage, "link-href-changed");
		await expect(changeBars(sharedPage).first()).toBeVisible();
		await expect.poll(() => paintedWith(changeBars(sharedPage).first(), "--color-status-modified")).toBe(true);
	});

	test("bars, triangles and arrows share one axis", async ({ catalogPage, sharedPage }) => {
		test.setTimeout(180_000);
		await openCase(catalogPage, sharedPage, "inline-word-edit");
		const bar = changeBars(sharedPage).first();
		await expect(bar).toBeVisible();
		const axis = await signCenter.bar(sharedPage);
		expect(
			await bar.evaluate((node) => {
				const { left, top, width, height } = node.getBoundingClientRect();
				return node.contains(document.elementFromPoint(left + width / 2, top + height / 2));
			}),
			"the bar is not covered by anything",
		).toBe(true);

		await openCase(catalogPage, sharedPage, "deleted-paragraph");
		await expect.poll(() => signCenter.triangle(sharedPage)).toBeCloseTo(axis, 0);
		await openCase(catalogPage, sharedPage, "moved-block");
		await expect.poll(() => signCenter.arrow(sharedPage)).toBeCloseTo(axis, 0);
		for (const id of ["nested-list-item", "table-cell-edited"]) {
			await openCase(catalogPage, sharedPage, id);
			await expect(changeBars(sharedPage).first()).toBeVisible();
			await expect.poll(() => signCenter.bar(sharedPage)).toBeCloseTo(axis, 0);
		}
	});

	test("marks keep their offset from the text in a narrow window", async ({ catalogPage, sharedPage }) => {
		test.setTimeout(180_000);
		await openCase(catalogPage, sharedPage, "deleted-with-edit");
		await expect(changeBars(sharedPage).first()).toBeVisible();
		const wideTriangle = await settledOffset(sharedPage, "triangle");
		const wideBar = await settledOffset(sharedPage, "bar");
		await whileNarrow(sharedPage, async () => {
			await keepsOffset(sharedPage, "triangle", wideTriangle);
			await keepsOffset(sharedPage, "bar", wideBar);
			await expect
				.poll(async () =>
					Math.abs((await signCenter.triangle(sharedPage)) - (await signCenter.bar(sharedPage))),
				)
				.toBeLessThanOrEqual(1);
		});

		await openCase(catalogPage, sharedPage, "moved-block");
		await expect(movedTo(sharedPage)).toHaveCount(1);
		const wideArrow = await settledOffset(sharedPage, "arrow");
		await whileNarrow(sharedPage, () => keepsOffset(sharedPage, "arrow", wideArrow));

		await openCase(catalogPage, sharedPage, "nested-list-item");
		await expect(changeBars(sharedPage).first()).toBeVisible();
		const wideNested = await settledOffset(sharedPage, "bar");
		await whileNarrow(sharedPage, () => keepsOffset(sharedPage, "bar", wideNested));
	});

	test("the seam zone toggles a deletion and passes clicks below it to the text", async ({
		catalogPage,
		sharedPage,
	}) => {
		test.setTimeout(120_000);
		await openCase(catalogPage, sharedPage, "deleted-paragraph");
		const marker = deletedMarkers(sharedPage);
		await expect(marker).toHaveCount(1);
		const box = await marker.boundingBox();
		const zoneY = (box?.y ?? 0) - 6;
		const midX = (box?.x ?? 0) + (box?.width ?? 0) / 2;
		const opacity = () => marker.evaluate((node) => getComputedStyle(node).opacity);
		await expect.poll(opacity).toBe("0.75");
		await sharedPage.mouse.move(midX, zoneY);
		await expect.poll(opacity).toBe("1");
		await sharedPage.mouse.click(midX, zoneY);
		await expect(marker).toHaveAttribute("aria-expanded", "true");

		const expandedBox = await marker.boundingBox();
		await sharedPage.mouse.click((expandedBox?.x ?? 0) + (await columnAxis(marker)), (expandedBox?.y ?? 0) - 5);
		await expect(marker).toHaveAttribute("aria-expanded", "false");

		const zoneBottom = await marker.evaluate((node) => {
			const style = getComputedStyle(node, "::after");
			return node.getBoundingClientRect().top + Number.parseFloat(style.top) + Number.parseFloat(style.height);
		});
		await sharedPage.mouse.click(midX, zoneBottom + 1);
		await expect(marker).toHaveAttribute("aria-expanded", "false");
		// 1px below the zone is the gap between paragraphs; browser and ProseMirror disagree on
		// which neighbour gets the caret, so both sides of the seam are accepted.
		expect(
			await marker.evaluate((node) => {
				const selection = document.getSelection();
				const anchor = selection?.anchorNode;
				const element = anchor?.nodeType === Node.ELEMENT_NODE ? (anchor as Element) : anchor?.parentElement;
				const caretBlock = element?.closest(".ProseMirror > *");
				if (!caretBlock) return "caret outside the editor";
				const deleted = node.closest(".ProseMirror > *");
				if (!deleted) return "collapsed deletion not found";
				if (![deleted.previousElementSibling, deleted.nextElementSibling].includes(caretBlock))
					return `caret in "${caretBlock.textContent?.slice(0, 24)}"`;
				const offset = selection?.anchorOffset ?? -1;
				if (caretBlock === deleted.nextElementSibling)
					return offset === 0 ? "at the seam" : `offset ${offset} in the next block`;
				const anchorLength = anchor?.nodeType === Node.TEXT_NODE ? (anchor.textContent ?? "").length : -1;
				return offset === anchorLength
					? "at the seam"
					: `offset ${offset} of ${anchorLength} in the previous block`;
			}),
		).toBe("at the seam");
		expect(await article(sharedPage).evaluate((node) => node.contains(document.activeElement))).toBe(true);
	});

	test("seams are drawn for the first and the last block", async ({ catalogPage, sharedPage }) => {
		test.setTimeout(120_000);
		for (const id of ["deleted-first", "deleted-last"]) {
			await openCase(catalogPage, sharedPage, id);
			await expect.poll(() => seamIsDrawn(sharedPage), { message: id }).toBe(true);
		}
	});

	test("a deleted video and tabs block open to full height and fold back", async ({ catalogPage, sharedPage }) => {
		test.setTimeout(180_000);
		for (const id of ["video-deleted", "tabs-block-deleted"]) {
			await openCase(catalogPage, sharedPage, id);
			const collapsed = deletedMarkers(sharedPage).first();
			await expect(collapsed).toBeAttached();
			await expect.poll(() => deletedHeight(collapsed), { message: id }).toBe(0);

			const collapsedBox = await collapsed.boundingBox();
			const seamX = (collapsedBox?.x ?? 0) + (collapsedBox?.width ?? 0) / 2;
			await sharedPage.mouse.click(seamX, (collapsedBox?.y ?? 0) - 6);
			await expect(collapsed).toHaveAttribute("aria-expanded", "true");
			await expect.poll(() => deletedHeight(collapsed), { message: id }).toBeGreaterThan(10);

			const openedBox = await collapsed.boundingBox();
			await sharedPage.mouse.click((openedBox?.x ?? 0) + (await columnAxis(collapsed)), (openedBox?.y ?? 0) - 5);
			await expect(collapsed).toHaveAttribute("aria-expanded", "false");
			await expect.poll(() => deletedHeight(collapsed), { message: id }).toBe(0);
		}
	});
});
