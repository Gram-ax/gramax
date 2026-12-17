import { expect } from "@playwright/test";
import { editorTest } from "@web/fixtures/editor.fixture";

const ROWS = 60;

const longTable = [
	"| Name | Value | Note |",
	"|---|---|---|",
	...Array.from({ length: ROWS }, (_, i) => `| Row ${i + 1} | ${i + 1} | Note ${i + 1} |`),
].join("\n");

const tallShortTable = [
	"## Section before",
	"",
	...Array.from({ length: 4 }, (_, i) => `Lead paragraph ${i + 1}.\n`),
	'<table header="row">',
	"<colgroup><col /><col /><col /></colgroup>",
	"<tr><td><p>Period</p></td><td><p>Plan</p></td><td><p>Rationale</p></td></tr>",
	...Array.from({ length: 3 }, (_, r) => {
		const lines = Array.from({ length: 8 }, (__, l) => `<p>Row ${r + 1} detail line ${l + 1} with text.</p>`).join(
			"",
		);
		return `<tr><td><p>Row ${r + 1}</p></td><td>${lines}</td><td>${lines}</td></tr>`;
	}),
	"</table>",
	"",
	"## Section after",
	"",
	...Array.from({ length: 24 }, (_, i) => `Trailing paragraph ${i + 1} to keep the article scrollable.\n`),
].join("\n");

editorTest.describe("Table sticky header", () => {
	editorTest(
		"header row stays at the top of the article while a long table scrolls",
		async ({ editor, sharedPage }) => {
			await editor.setMarkdown(longTable);
			await editor.forceSave();
			await sharedPage.reload();

			const scroller = sharedPage.getByTestId("article-scroll-container");
			const table = editor.body.getByRole("table");
			const rows = table.getByRole("row");
			const headerRow = rows.first();
			await expect(rows).toHaveCount(ROWS + 1);
			await expect(headerRow).toContainText("Name");

			await rows.nth(ROWS / 2).scrollIntoViewIfNeeded();
			await scroller.hover();
			await sharedPage.mouse.wheel(0, 200);
			// biome-ignore lint/plugin: the sticky wrapper is a bare div with no role, its state only a data attribute
			const wrapper = sharedPage.locator('.sticky-table-wrapper[data-sticky-row-active="true"]');
			await expect(wrapper).toHaveCount(1);

			const scrollerHandle = await scroller.elementHandle();
			const offset = () =>
				headerRow.evaluate(
					(row, s) => row.getBoundingClientRect().top - s.getBoundingClientRect().top,
					scrollerHandle,
				);
			await expect.poll(offset).toBeGreaterThanOrEqual(0);
			expect(await offset()).toBeLessThan(100);

			// Read in the same task as the scroll: scroll handlers have not run yet, so this is where the
			// browser itself paints the stuck row in the next frame — no catching up a frame later.
			const offsetRightAfterScroll = await headerRow.evaluate((row, s) => {
				const before = row.getBoundingClientRect().top - s.getBoundingClientRect().top;
				s.scrollBy(0, 50);
				return { before, after: row.getBoundingClientRect().top - s.getBoundingClientRect().top };
			}, scrollerHandle);
			expect(offsetRightAfterScroll.after).toBeCloseTo(offsetRightAfterScroll.before, 0);
		},
	);

	editorTest("header row of a table inside tabs sticks right below the tab bar", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(
			[
				"<tabs>",
				'<tab name="A">',
				"",
				longTable,
				"",
				"</tab>",
				'<tab name="B">',
				"",
				"B",
				"",
				"</tab>",
				"</tabs>",
			].join("\n"),
		);
		await editor.forceSave();
		await sharedPage.reload();

		const scroller = sharedPage.getByTestId("article-scroll-container");
		// biome-ignore lint/plugin: the tabs switch bar is a layout container without an accessible role
		const tabBar = editor.body.locator('[data-component="tabs"] .switch');
		const table = editor.body.getByRole("table");
		const rows = table.getByRole("row");
		await expect(rows).toHaveCount(ROWS + 1);

		await rows.nth(ROWS / 2).scrollIntoViewIfNeeded();
		await scroller.hover();
		await sharedPage.mouse.wheel(0, 200);
		// biome-ignore lint/plugin: the sticky wrapper is a bare div with no role, its state only a data attribute
		await expect(sharedPage.locator('.sticky-table-wrapper[data-sticky-row-active="true"]')).toHaveCount(1);

		const top = (locator: typeof tabBar) => locator.evaluate((el) => el.getBoundingClientRect().top);
		await expect.poll(async () => (await top(tabBar)) - (await top(scroller))).toBeLessThan(1);

		const tabBarBottom = await tabBar.evaluate((el) => el.getBoundingClientRect().bottom);
		await expect.poll(() => top(rows.first())).toBeGreaterThanOrEqual(tabBarBottom - 1);
		expect(await top(rows.first())).toBeLessThanOrEqual(tabBarBottom + 1);

		const cellEdges = (row: typeof tabBar) =>
			row.evaluate((tr) =>
				Array.from(tr.children, (cell) => {
					const { left, right } = cell.getBoundingClientRect();
					return [left, right];
				}),
			);
		const headerEdges = await cellEdges(rows.first());
		const bodyEdges = await cellEdges(rows.nth(1));
		expect(headerEdges).toHaveLength(bodyEdges.length);
		const shifts = headerEdges.flat().map((edge, i) => Math.abs(edge - bodyEdges.flat()[i]));
		expect(Math.max(...shifts)).toBeLessThanOrEqual(1);
	});

	editorTest(
		"short table header unsticks smoothly without jumping when scrolling past its end",
		async ({ editor, sharedPage }) => {
			await editor.setMarkdown(tallShortTable);
			await editor.forceSave();
			await sharedPage.reload();

			const scroller = sharedPage.getByTestId("article-scroll-container");
			const table = editor.body.getByRole("table");
			const rows = table.getByRole("row");
			const headerRow = rows.first();
			const lastRow = rows.last();
			// biome-ignore lint/plugin: the sticky wrapper is a bare div with no role, its state only a data attribute
			const wrapper = sharedPage.locator(".sticky-table-wrapper").first();

			await expect(rows).toHaveCount(4);

			const waitTwoFrames = () =>
				scroller.evaluate(
					() =>
						new Promise<void>((resolve) =>
							requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
						),
				);

			// Scroll into the middle of the 4-row tall table where the header must stick at the top.
			await rows.nth(1).scrollIntoViewIfNeeded();
			await expect
				.poll(async () => {
					await scroller.evaluate((el) => el.scrollBy(0, 60));
					await waitTwoFrames();
					return wrapper.getAttribute("data-sticky-row-active");
				})
				.toBe("true");

			const measureState = async () => {
				const scrollerHandle = await scroller.elementHandle();
				return headerRow.evaluate(
					(row, { s, last }) => {
						const sr = s.getBoundingClientRect();
						const rr = row.getBoundingClientRect();
						const lr = last.getBoundingClientRect();
						return {
							active:
								row.closest(".sticky-table-wrapper")?.getAttribute("data-sticky-row-active") === "true",
							topOffset: rr.top - sr.top,
							bottomOffset: rr.bottom - sr.top,
							height: rr.height,
							lastBottomOffset: lr.bottom - sr.top,
							clientHeight: s.clientHeight,
						};
					},
					{ s: scrollerHandle!, last: (await lastRow.elementHandle())! },
				);
			};

			const stuckState = await measureState();
			expect(stuckState.active).toBe(true);

			// Jump past the table's midpoint in one step: header must unstick instead of clamping to its own fixed rect.
			await scroller.evaluate(
				(s, targetDelta) => {
					s.scrollTop += targetDelta;
				},
				stuckState.lastBottomOffset - (stuckState.clientHeight / 2 - stuckState.height - 60),
			);
			await waitTwoFrames();
			await expect(wrapper).not.toHaveAttribute("data-sticky-row-active", "true");

			// Jump back into the stuck region above the midpoint, then step down 10px at a time across unstick.
			const current = await measureState();
			await scroller.evaluate(
				(s, targetDelta) => {
					s.scrollTop += targetDelta;
				},
				current.lastBottomOffset - (current.clientHeight / 2 + 120),
			);
			await waitTwoFrames();
			await expect(wrapper).toHaveAttribute("data-sticky-row-active", "true");

			let prevTopOffset = (await measureState()).topOffset;
			let lastActiveBottomOffset = Number.POSITIVE_INFINITY;
			for (let step = 0; step < 40; step++) {
				await scroller.evaluate((s) => s.scrollBy(0, 10));
				await waitTwoFrames();
				const state = await measureState();
				if (!state.active) break;
				expect(state.topOffset).toBeLessThanOrEqual(prevTopOffset + 0.5);
				prevTopOffset = state.topOffset;
				lastActiveBottomOffset = state.bottomOffset;
			}

			await expect(wrapper).not.toHaveAttribute("data-sticky-row-active", "true");
			expect(lastActiveBottomOffset).toBeLessThanOrEqual(15);

			// Step back up 10px at a time: header must re-stick smoothly near the top edge without popping in at 20+px.
			let firstRestickBottomOffset = Number.POSITIVE_INFINITY;
			for (let step = 0; step < 40; step++) {
				await scroller.evaluate((s) => s.scrollBy(0, -10));
				await waitTwoFrames();
				const state = await measureState();
				if (state.active) {
					firstRestickBottomOffset = state.bottomOffset;
					break;
				}
			}

			await expect(wrapper).toHaveAttribute("data-sticky-row-active", "true");
			expect(firstRestickBottomOffset).toBeLessThanOrEqual(15);
		},
	);
});
