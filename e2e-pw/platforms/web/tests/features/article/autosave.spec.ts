import { expect, type Page } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import { ArticleEditorPom } from "@web/pom/editor.pom";

// Smoke coverage for the save path (AppBusy -> useBusy("save") -> индикатор у крошек):
// autosave persistence, no data loss on article switch, and a correct forceSave.
// No sleep() anywhere here — that's the whole point.

catalogTest.use({
	startUrl: "/autosave-check/start",
	files: {
		"autosave-check": {
			"doc-root.yml": "title: Autosave Check\n",
			"start.md": "---\ntitle: Start\n---\n",
			"first.md": "---\ntitle: First\n---\n",
			"second.md": "---\ntitle: Second\n---\n",
		},
	},
});

catalogTest.describe("autosave", () => {
	catalogTest("typed content survives a reload once the indicator clears", async ({ sharedPage, catalogPage }) => {
		const editor = new ArticleEditorPom(catalogPage);
		await editor.focusAtEnd();
		await editor.type("Autosave Reload Check");

		// Ждём индикатор сохранения — то же, что видит юзер: точка у крошек гаснет, когда правка
		// доехала. Не вакуумно: hold берётся синхронно с правкой, так что к этому моменту
		// состояние уже "saving".
		await expect(sharedPage.getByTestId("save-status")).toHaveAttribute("data-state", "saved");

		// 20+ keystrokes arm the debounce once (content + title), they don't save per key.
		// A broken debounce mints a hold per keystroke (~40+); 8 leaves slack for CI hiccups
		// where a keystroke gap exceeds the debounce and legitimately re-arms.
		const saveHolds = await sharedPage.evaluate(() => window.appBusy?.().created.save ?? 0);
		expect(saveHolds, "save holds created while typing").toBeLessThanOrEqual(8);

		await sharedPage.reload({ waitUntil: "domcontentloaded" });

		await expect(sharedPage.getByText("Autosave Reload Check")).toBeVisible();
	});
});

catalogTest.describe("unsaved input on article switch", () => {
	// These target the debounce window itself: the switch must happen before the save fires, so the
	// window has to outlast a locator resolution under a loaded machine. 1000ms was not enough with
	// four workers busy; 3000 is the subject of the test, not a pause (rule: timing-window tests own
	// their timing). The override is read once at load, hence the reload.
	catalogTest.beforeEach(async ({ sharedPage }) => {
		await sharedPage.evaluate(() => window.localStorage.setItem("gx-timing-saveDebounceMs", "3000"));
		await sharedPage.reload();
	});

	const TYPED = "Edited just before switching away";

	// Nav-tree links wrap a listitem; the article's own jump-to-next link (same name) doesn't.
	const navLink = (page: Page, name: string) =>
		page.getByRole("link", { name, exact: true }).filter({ has: page.getByRole("listitem") });

	const openFirst = async (page: Page, catalogPage: CatalogPage) => {
		await navLink(page, "First").click();
		const editor = new ArticleEditorPom(catalogPage);
		await expect(editor.title).toHaveText("First");
		return editor;
	};

	// Away before the save fires, then straight back.
	const switchAwayAndBack = async (page: Page) => {
		await navLink(page, "Second").click();
		await page.goBack();
	};

	catalogTest(
		"text typed into the body is there after switching away and back",
		async ({ sharedPage, catalogPage }) => {
			const editor = await openFirst(sharedPage, catalogPage);
			await editor.focusAtEnd();
			await editor.type(TYPED);

			await switchAwayAndBack(sharedPage);

			await expect(editor.title).toHaveText("First");
			await expect(editor.body).toContainText(TYPED);
		},
	);

	catalogTest(
		"text typed into the title is there after switching away and back",
		async ({ sharedPage, catalogPage }) => {
			const editor = await openFirst(sharedPage, catalogPage);
			await editor.focusAtTitleEnd();
			await editor.type(TYPED);

			await switchAwayAndBack(sharedPage);

			// The title is written after the content, and the read coming back has to wait for both.
			await expect(editor.title).toHaveText(`First${TYPED}`);
		},
	);

	catalogTest(
		"text typed in the markdown source is there after switching away and back",
		async ({ sharedPage, catalogPage }) => {
			const editor = await openFirst(sharedPage, catalogPage);
			// The source view lives in the url (?mode=markdown), so the way back lands in it again.
			await sharedPage.getByRole("button", { name: "Source text" }).click();
			const source = sharedPage.getByRole("textbox", { name: /Editor content/ });
			await source.focus();
			await expect(source).toBeFocused();
			await sharedPage.keyboard.press("Control+End");
			await sharedPage.keyboard.type(`\n\n${TYPED}`, { delay: 25 });

			await switchAwayAndBack(sharedPage);

			// Read off the article file: leaving the view used to drop what its debounce had not written yet.
			await expect.poll(() => editor.markdown()).toContain(TYPED);
		},
	);
});

catalogTest.describe("forceSave", () => {
	catalogTest(
		"is a no-op before any input, and flushes title + content in one call",
		async ({ sharedPage, catalogPage }) => {
			const editor = new ArticleEditorPom(catalogPage);

			// Fresh article, zero input yet -- must not throw.
			await editor.forceSave();

			await editor.focusAtEnd();
			await editor.type("ForceSave Title");
			await editor.press("Enter");
			await editor.type("ForceSave body content");
			await editor.forceSave();

			await sharedPage.reload();

			await expect(sharedPage.getByText("ForceSave Title")).toBeVisible();
			await expect(sharedPage.getByText("ForceSave body content")).toBeVisible();
		},
	);
});
