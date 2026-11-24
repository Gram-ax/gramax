import { expect, type Page } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import { chooseConflictVersion, closeConflictPanel, conflictPanel, conflictVersion } from "@web/pom/conflict-panel.pom";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { changeBars, deletedMarkers, seamIsDrawn } from "@web/utils/diffSeam";

const CATALOG = "conflict-catalog";
const MINE = "The release ships on Friday.";
const INCOMING = "The release ships on Monday.";

const conflictArticle = (title: string, mine: string, incoming: string, base?: string) =>
	[
		"---",
		`title: ${title}`,
		"---",
		"",
		"Before the conflict.",
		"",
		"<<<<<<< HEAD",
		mine,
		...(base === undefined ? [] : [`||||||| base${base ? `\n${base}` : ""}`]),
		"=======",
		incoming,
		">>>>>>> origin/master",
		"",
		"After the conflict.",
		"",
	].join("\n");

catalogTest.use({
	startUrl: `/${CATALOG}/article`,
	files: {
		[CATALOG]: {
			"doc-root.yml": "title: Conflict Catalog\n",
			"article.md": conflictArticle("Article", MINE, INCOMING),
			"added.md": conflictArticle("Added", MINE, INCOMING, ""),
			"deleted-there.md": conflictArticle("Deleted there", MINE, "", "The release ships soon."),
			"deleted-here.md": conflictArticle("Deleted here", "", INCOMING, "The release ships soon."),
			"plain.md": "---\ntitle: Plain\n---\n\nFirst paragraph.\n\nSecond paragraph.\n",
			"tall.md": conflictArticle(
				"Tall",
				Array.from({ length: 12 }, (_, index) => `Mine paragraph ${index + 1}.`).join("\n\n"),
				Array.from({ length: 12 }, (_, index) => `Incoming paragraph ${index + 1}.`).join("\n\n"),
			),
		},
	},
});

const conflictStripe = "Conflict";

const openConflict = async (page: Page) => {
	const popover = conflictPanel(page);
	if (!(await popover.isVisible())) await page.getByRole("button", { exact: true, name: conflictStripe }).click();
	await expect(popover).toBeVisible();
	return popover;
};

const article = (body: string[]) => ["Before the conflict.", "", ...body, "", "After the conflict."].join("\n");

catalogTest.describe("a conflict in an article is resolved in place", () => {
	catalogTest(
		"the article keeps my version, and the window shows the repository's, marked, with the versions to choose",
		async ({ catalogPage, sharedPage }) => {
			await expect(sharedPage.getByText(MINE, { exact: true })).toBeVisible();
			await expect(sharedPage.getByText(INCOMING, { exact: true })).toBeHidden();

			const popover = await openConflict(sharedPage);

			// The article already shows my version, so the window shows the other one: the repository's
			// wording, with my word beside it as the one it replaces, instead of a section of my own.
			await catalogTest.step("the stripe opens the version from the repository", async () => {
				await expect
					.soft(popover.getByRole("heading", { name: "Conflict: you both changed this block" }))
					.toBeVisible();
				// biome-ignore lint/plugin: the inline change marks are bare spans with no role to select by
				await expect.soft(popover.locator(".diff-inline-replaced")).toHaveText("Monday");
				// biome-ignore lint/plugin: the inline change marks are bare spans with no role to select by
				await expect.soft(popover.locator(".diff-inline-deleted")).toHaveText("Friday");
			});

			// The comparison styles are loaded on demand, and the window is the first place they are needed:
			// without them both versions read as one run of plain text.
			await catalogTest.step("marks the versions with the comparison styles loaded", async () => {
				// biome-ignore lint/plugin: the inline change marks are bare spans with no role to select by
				const mark = popover.locator(".diff-inline-inserted, .diff-inline-replaced").first();

				await expect(mark).toBeVisible();
				await expect
					.configure({ soft: true })
					.poll(() => mark.evaluate((node) => getComputedStyle(node).backgroundColor))
					.not.toBe("rgba(0, 0, 0, 0)");
			});

			// Both edited one block: there is nothing to put side by side, so keeping both is not offered.
			await catalogTest.step("offers mine and theirs and keeps the markers in the file", async () => {
				await expect.soft(conflictVersion(popover, "mine")).toBeVisible();
				await expect.soft(conflictVersion(popover, "incoming")).toBeVisible();
				await expect.soft(conflictVersion(popover, "both")).toBeHidden();
				await sharedPage.getByRole("button", { exact: true, name: conflictStripe }).click();
				await expect.soft(popover).toBeHidden();

				// The blocks around the conflict are ordinary article text and stay outside the node.
				await expect.soft(sharedPage.getByText("Before the conflict.")).toBeVisible();
				await expect.soft(sharedPage.getByText("After the conflict.")).toBeVisible();

				await new ArticleEditorPom(catalogPage).assertMarkdownContains("<<<<<<< HEAD");
			});
		},
	);

	// A conflict can cover a whole article; its window has to open where the reader clicked, the way
	// the window of an ordinary change does, instead of jumping to the top of the stripe.
	catalogTest("opens the window where the stripe was clicked", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto(`/${CATALOG}/tall`);
		await catalogPage.waitForLoad();

		const stripe = sharedPage.getByRole("button", { exact: true, name: conflictStripe });
		const box = await stripe.boundingBox();
		const clickY = box.y + box.height / 2;
		await stripe.click({ position: { x: box.width / 2, y: box.height / 2 } });

		const popover = conflictPanel(sharedPage);
		await expect(popover).toBeVisible();
		const popoverBox = await popover.boundingBox();

		// Above or below the click, but anchored to it rather than to the top of the stripe.
		expect(
			Math.min(Math.abs(popoverBox.y - clickY), Math.abs(popoverBox.y + popoverBox.height - clickY)),
		).toBeLessThan(80);
	});

	// Nothing in the article is marked as added or deleted: the conflict is a decision, not an edit.
	catalogTest("the conflict carries no marks of a comparison", async ({ sharedPage }) => {
		await expect(sharedPage.getByRole("button", { exact: true, name: conflictStripe })).toBeVisible();

		expect(await seamIsDrawn(sharedPage)).toBe(false);
	});

	catalogTest(
		"keeping my version writes it alone, and undo brings the conflict back",
		async ({ catalogPage, sharedPage }) => {
			const editor = new ArticleEditorPom(catalogPage);

			const popover = await openConflict(sharedPage);
			await chooseConflictVersion(popover, "mine");
			await closeConflictPanel(sharedPage);

			// The stripe stays where the conflict was, in the colour of a decision already made.
			await editor.assertMarkdown(article([MINE]));

			await editor.focus();
			await editor.press("ControlOrMeta+Z");

			// The resolution is one transaction, so one undo puts the whole conflict back — the node,
			// the stripe and the markers in the file.
			await expect(sharedPage.getByRole("button", { exact: true, name: conflictStripe })).toBeVisible();
			await editor.assertMarkdownContains("<<<<<<< HEAD");
		},
	);

	catalogTest("taking the incoming version writes it alone", async ({ catalogPage, sharedPage }) => {
		const popover = await openConflict(sharedPage);
		await chooseConflictVersion(popover, "incoming");

		await new ArticleEditorPom(catalogPage).assertMarkdown(article([INCOMING]));
	});

	// The window stays open after a choice, so a second thought costs one click.
	catalogTest("a version taken can be changed in the same window", async ({ catalogPage, sharedPage }) => {
		const popover = await openConflict(sharedPage);
		await chooseConflictVersion(popover, "incoming");
		await chooseConflictVersion(popover, "mine");

		await new ArticleEditorPom(catalogPage).assertMarkdown(article([MINE]));
	});

	// The open conflict shows my side, so typing into it is writing my own answer.
	catalogTest("editing the conflict text in the article resolves it", async ({ catalogPage, sharedPage }) => {
		await sharedPage.getByText(MINE, { exact: true }).click();
		await sharedPage.keyboard.press("End");
		await sharedPage.keyboard.type(" Or later.");

		await expect(sharedPage.getByRole("button", { exact: true, name: "Conflict resolved" })).toBeVisible();
		await new ArticleEditorPom(catalogPage).assertMarkdown(article([`${MINE} Or later.`]));
	});

	catalogTest(
		"keeping both of two added blocks writes mine first and the incoming one after it",
		async ({ catalogPage, sharedPage }) => {
			await catalogPage.goto(`/${CATALOG}/added`);
			await catalogPage.waitForLoad();

			const popover = await openConflict(sharedPage);
			await expect(popover.getByRole("heading", { name: "Conflict: you both added a new block" })).toBeVisible();
			await chooseConflictVersion(popover, "both");

			await new ArticleEditorPom(catalogPage).assertMarkdown(article([MINE, "", INCOMING]));
		},
	);

	catalogTest("a block the other version deleted goes when theirs is taken", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto(`/${CATALOG}/deleted-there`);
		await catalogPage.waitForLoad();

		const popover = await openConflict(sharedPage);
		await expect(
			popover.getByRole("heading", { name: "Conflict: you changed the block, the other version deleted it" }),
		).toBeVisible();
		await chooseConflictVersion(popover, "incoming");

		const editor = new ArticleEditorPom(catalogPage);
		await expect.poll(() => editor.markdown()).not.toContain("<<<<<<<");
		expect(await editor.markdown()).not.toContain(MINE);
	});

	catalogTest("a block I deleted comes back when theirs is taken", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto(`/${CATALOG}/deleted-here`);
		await catalogPage.waitForLoad();

		const popover = await openConflict(sharedPage);
		await expect(
			popover.getByRole("heading", { name: "Conflict: you deleted the block, the other version changed it" }),
		).toBeVisible();
		await chooseConflictVersion(popover, "incoming");

		const editor = new ArticleEditorPom(catalogPage);
		await expect.poll(() => editor.markdown()).not.toContain("<<<<<<<");
		expect(await editor.markdown()).toContain(INCOMING);
	});

	// The gap click adds an empty paragraph where a block is clicked near its edge. Around a conflict
	// it would drop that paragraph between the sides.
	catalogTest("a click just above the conflict adds no paragraph", async ({ catalogPage, sharedPage }) => {
		const editor = new ArticleEditorPom(catalogPage);
		const before = await editor.markdown();
		// biome-ignore lint/plugin: the conflict node has no role to select by, only its stripe does
		const conflict = sharedPage.locator("[data-git-conflict]").first();
		const box = await conflict.boundingBox();

		await sharedPage.mouse.click(box.x + box.width / 2, box.y + 2);
		await sharedPage.mouse.click(box.x + box.width / 2, box.y - 2);

		await editor.assertMarkdown(before);
	});

	catalogTest("the window resolves from the keyboard", async ({ catalogPage, sharedPage }) => {
		const popover = await openConflict(sharedPage);
		const take = conflictVersion(popover, "incoming");
		await take.focus();
		await expect(take).toBeFocused();
		await sharedPage.keyboard.press("Enter");

		await new ArticleEditorPom(catalogPage).assertMarkdown(article([INCOMING]));
	});

	catalogTest("the conflict and its stripe survive the theme switch", async ({ sharedPage }) => {
		await sharedPage.getByRole("button", { name: "Change theme" }).click();
		// biome-ignore lint/plugin: the theme is a class on the html element, which has no role to select by
		await expect(sharedPage.locator("html")).toHaveClass(/dark/);

		await expect(sharedPage.getByText(MINE, { exact: true })).toBeVisible();
		await expect(sharedPage.getByRole("button", { exact: true, name: conflictStripe })).toBeVisible();
	});

	// An article nobody is comparing must stay plain: the comparison is switched on for a revision,
	// and an editor that switched it on for itself would mark the reader's own typing as somebody
	// else's change.
	catalogTest("an article without a conflict is not compared with itself", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto(`/${CATALOG}/plain`);
		await expect(sharedPage.getByText("Second paragraph.", { exact: true })).toBeVisible();

		const editor = new ArticleEditorPom(catalogPage);
		await editor.focusAtEnd();
		await editor.press("Backspace");
		await editor.type(" and more.");
		await editor.forceSave();
		await expect(sharedPage.getByText("Second paragraph and more.", { exact: true })).toBeVisible();

		// Compared with itself, the article would mark the replaced period and the typed words as a change.
		// The comparison redraws `contentCompare.debounce` (300 ms) after the last keystroke, so one look
		// straight after typing comes too early: the article has to stay unmarked over three looks half a
		// second apart.
		// biome-ignore lint/plugin: the inline change marks are bare spans with no role to select by
		const inlineMarks = editor.proseMirror.locator(
			".diff-inline-inserted, .diff-inline-replaced, .diff-inline-deleted",
		);
		let unmarkedLooks = 0;
		await expect
			.poll(
				async () => {
					const marks =
						(await inlineMarks.count()) +
						(await changeBars(sharedPage).count()) +
						(await deletedMarkers(sharedPage).count());
					unmarkedLooks = marks === 0 ? unmarkedLooks + 1 : 0;
					return unmarkedLooks;
				},
				{ intervals: [500] },
			)
			.toBe(3);
	});

	// The browser context belongs to the worker, so the size is put back before the next case rather
	// than declared on this one.
	catalogTest("the window resolves the conflict at phone width", async ({ catalogPage, sharedPage }) => {
		const viewport = sharedPage.viewportSize() ?? { width: 1280, height: 720 };
		await sharedPage.setViewportSize({ width: 375, height: 812 });

		try {
			await expect(sharedPage.getByText(MINE, { exact: true })).toBeVisible();
			const popover = await openConflict(sharedPage);
			await chooseConflictVersion(popover, "incoming");

			await new ArticleEditorPom(catalogPage).assertMarkdown(article([INCOMING]));
		} finally {
			await sharedPage.setViewportSize(viewport);
		}
	});
});
