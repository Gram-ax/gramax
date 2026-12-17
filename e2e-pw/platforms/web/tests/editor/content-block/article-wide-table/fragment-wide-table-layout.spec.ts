import { expect, type Page } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

const WIDE_TABLE_HEADERS = [
	"rule_id",
	"priority",
	"source_system",
	"target_system",
	"entity",
	"field_name",
	"field_type",
	"is_required",
	"default_value",
	"validation",
	"transform",
	"owner",
	"created_at",
	"updated_at",
	"status",
	"version",
	"comment",
	"checksum",
];

const makeWideTable = (marker: string) =>
	[
		`| ${WIDE_TABLE_HEADERS.join(" | ")} |`,
		`| ${WIDE_TABLE_HEADERS.map(() => "---").join(" | ")} |`,
		`| ${marker} | 70 | billing-core | dwh-staging | customer_invoice | total_amount_gross | decimal(18,4) | true | 0.0000 | range:0..1e9 | round_half_up | finance-integrations | 2026-03-11 | 2026-08-04 | active | 7 | recalculation | 9f2ac41b |`,
	].join("\n");

const makeNarrowTable = (marker: string) => ["| key | value |", "| --- | --- |", `| ${marker} | ok |`].join("\n");

const FILES = {
	"frag-wide": {
		".doc-root.yml": ["title: Fragment Wide Table", "syntax: xml", "supportedLanguages: []"].join("\n"),
		"article.md": [
			"---",
			"title: Fragment wide table article",
			"---",
			"",
			"Regular paragraph text for column width measurement.",
			"",
			makeWideTable("REGULAR-WIDE"),
			"",
			'<fragment id="wide" />',
			"",
			'<fragment id="nested" />',
			"",
			"<note>",
			"",
			'<fragment id="frag-in-note" />',
			"",
			"</note>",
			"",
		].join("\n"),
		".gramax": {
			fragments: {
				"wide.md": [
					"---",
					"title: Wide table fragment",
					"---",
					"",
					makeWideTable("TOP-FRAG-WIDE"),
					"",
					makeNarrowTable("TOP-FRAG-NARROW"),
					"",
					"<note>",
					"",
					makeWideTable("NOTE-IN-FRAG"),
					"",
					"</note>",
					"",
				].join("\n"),
				"nested.md": [
					"---",
					"title: Nested wide table fragment",
					"---",
					"",
					'<fragment id="nested-inner" />',
					"",
				].join("\n"),
				"nested-inner.md": [
					"---",
					"title: Nested inner wide table fragment",
					"---",
					"",
					makeWideTable("NESTED-FRAG-WIDE"),
					"",
				].join("\n"),
				"frag-in-note.md": [
					"---",
					"title: Fragment inside note",
					"---",
					"",
					makeWideTable("FRAG-IN-NOTE"),
					"",
				].join("\n"),
			},
		},
	},
};

const VIEWPORT = { width: 1440, height: 900 };

const openWithLeftNavigation = async (page: Page, pinned: boolean) => {
	await page.setViewportSize(VIEWPORT);
	await page.evaluate((value) => localStorage.setItem("SidebarsIsPin", String(value)), pinned);
	await page.reload();
	await expect
		.poll(() => page.evaluate(() => document.documentElement.getAttribute("data-left-sidebar-pinned")))
		.toBe(String(pinned));
	await expect(page.getByText("TOP-FRAG-WIDE", { exact: true })).toBeVisible({ timeout: 30_000 });
};

const measureTable = (page: Page, marker: string) =>
	page.evaluate((cellText) => {
		const wrappers = [...document.querySelectorAll<HTMLElement>(".article-layout .width-wrapper")];
		const wrapper = wrappers.find((w) => w.textContent?.includes(cellText));
		const scroll = wrapper?.querySelector<HTMLElement>(".scrollableContent");
		const viewport = document.querySelector<HTMLElement>(".catalog-viewport-content");
		const content = document.querySelector<HTMLElement>(".article-layout .article-content-wrapper");
		const text = document.querySelector<HTMLElement>(".article-layout .ProseMirror");
		const sidebar = document.querySelector<HTMLElement>("[data-sidebar=sidebar]");
		const note = wrapper?.closest<HTMLElement>(".admonition");
		if (!wrapper || !scroll || !viewport || !content || !text) return null;

		const viewportStyle = getComputedStyle(viewport);
		return {
			wrapper: wrapper.getBoundingClientRect().toJSON() as DOMRect,
			content: content.getBoundingClientRect().toJSON() as DOMRect,
			text: text.getBoundingClientRect().toJSON() as DOMRect,
			viewport: viewport.getBoundingClientRect().toJSON() as DOMRect,
			sidebar: sidebar ? (sidebar.getBoundingClientRect().toJSON() as DOMRect) : null,
			note: note ? (note.getBoundingClientRect().toJSON() as DOMRect) : null,
			hiddenByScroll: scroll.scrollWidth - scroll.clientWidth,
			rightNavigationWidth: Number.parseFloat(viewportStyle.getPropertyValue("--catalog-right-navigation-width")),
		};
	}, marker);

catalogTest.use({
	startUrl: "/-/-/-/-/frag-wide/article",
	files: FILES,
	isolated: true,
});

catalogTest.describe("Wide table inside a fragment in edit mode", () => {
	catalogTest(
		"extends beyond the article column like a regular table while nested tables stay contained",
		async ({ sharedPage }) => {
			await openWithLeftNavigation(sharedPage, false);

			await catalogTest.step("Top-level fragment table uses the free horizontal space", async () => {
				await expect(sharedPage.getByRole("complementary")).toBeHidden();
				await expect(async () => {
					const regular = await measureTable(sharedPage, "REGULAR-WIDE");
					const box = await measureTable(sharedPage, "TOP-FRAG-WIDE");
					expect(regular).not.toBeNull();
					expect(box).not.toBeNull();
					const { wrapper, content, text, viewport, hiddenByScroll, rightNavigationWidth } = box!;

					expect(wrapper.left).toBeLessThan(text.left - 100);
					expect(wrapper.right).toBeGreaterThan(text.right + 100);
					expect(wrapper.left).toBeGreaterThanOrEqual(content.left - 1);
					expect(wrapper.left).toBeLessThanOrEqual(content.left + 1);
					expect(wrapper.left).toBeLessThanOrEqual(viewport.left + 1);
					expect(wrapper.right).toBeGreaterThanOrEqual(content.right - 1);
					expect(wrapper.right).toBeLessThanOrEqual(content.right + 1);
					expect(wrapper.right).toBeGreaterThan(viewport.right - rightNavigationWidth + 100);
					expect(Math.abs(wrapper.left - regular!.wrapper.left)).toBeLessThanOrEqual(1);
					expect(Math.abs(wrapper.right - regular!.wrapper.right)).toBeLessThanOrEqual(1);
					expect(hiddenByScroll).toBeGreaterThan(0);
				}).toPass();
			});

			await catalogTest.step("Nested top-level fragment table uses the free horizontal space", async () => {
				await expect(async () => {
					const box = await measureTable(sharedPage, "NESTED-FRAG-WIDE");
					expect(box).not.toBeNull();
					expect(box!.wrapper.left).toBeLessThan(box!.text.left - 100);
					expect(box!.wrapper.right).toBeGreaterThan(box!.text.right + 100);
				}).toPass();
			});

			await catalogTest.step("Narrow table in a fragment stays within the text column", async () => {
				await expect(async () => {
					const box = await measureTable(sharedPage, "TOP-FRAG-NARROW");
					expect(box).not.toBeNull();
					expect(box!.wrapper.left).toBeGreaterThanOrEqual(box!.text.left - 1);
					expect(box!.wrapper.right).toBeLessThanOrEqual(box!.text.right + 1);
				}).toPass();
			});

			await catalogTest.step("Tables inside a note stay contained inside the note", async () => {
				await expect(async () => {
					const inFrag = await measureTable(sharedPage, "NOTE-IN-FRAG");
					expect(inFrag).not.toBeNull();
					expect(inFrag!.note).not.toBeNull();
					expect(inFrag!.wrapper.left).toBeGreaterThanOrEqual(inFrag!.note!.left - 1);
					expect(inFrag!.wrapper.right).toBeLessThanOrEqual(inFrag!.note!.right + 1);

					const fragInNote = await measureTable(sharedPage, "FRAG-IN-NOTE");
					expect(fragInNote).not.toBeNull();
					expect(fragInNote!.note).not.toBeNull();
					expect(fragInNote!.wrapper.left).toBeGreaterThanOrEqual(fragInNote!.note!.left - 1);
					expect(fragInNote!.wrapper.right).toBeLessThanOrEqual(fragInNote!.note!.right + 1);
				}).toPass();
			});

			await catalogTest.step("Stays clear of the pinned navigation", async () => {
				await openWithLeftNavigation(sharedPage, true);
				await expect(sharedPage.getByRole("complementary")).toBeVisible();

				await expect(async () => {
					const box = await measureTable(sharedPage, "TOP-FRAG-WIDE");
					expect(box).not.toBeNull();
					expect(box!.sidebar).not.toBeNull();
					expect(box!.sidebar!.width).toBeGreaterThan(0);
					expect(box!.wrapper.left).toBeGreaterThanOrEqual(box!.sidebar!.right - 1);
					expect(box!.wrapper.right).toBeLessThanOrEqual(box!.viewport.right - box!.rightNavigationWidth + 1);
				}).toPass();
			});
		},
	);
});
