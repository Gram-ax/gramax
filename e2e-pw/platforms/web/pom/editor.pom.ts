import { randomUUID } from "node:crypto";
import { expect, type Locator, test } from "@playwright/test";
import type BaseSharedPage from "@shared-pom/page";
import type { Editor } from "@tiptap/core";
import type CatalogPage from "./catalog.page";

type ToolbarButton =
	| "bold"
	| "italic"
	| "strikethrough"
	| "headers"
	| "lists"
	| "code"
	| "table"
	| "note"
	| "notes"
	| "semiBlocks";

export type AssertMdOpts = {
	ignoreTabs?: boolean;
	skipAssertMarkdownValid?: boolean;
};

export type SetMarkdownOpts = {
	skipAssertMarkdownValid?: boolean;
};

const toolbarIconMap: Record<ToolbarButton, string> = {
	bold: "tb-bold",
	italic: "tb-italic",
	strikethrough: "tb-strikethrough",
	headers: "tb-headers",
	lists: "tb-lists",
	code: "tb-code",
	table: "tb-table",
	note: "tb-note",
	notes: "tb-notes",
	semiBlocks: "tb-semi-blocks",
};

const CURSOR_MARKER = "GXCURSORPOSITIONMARKER";

class EditorPom<P extends BaseSharedPage = BaseSharedPage> {
	constructor(
		protected _page: P,
		protected _testid: string,
	) {}

	get editable(): Locator {
		return this._page.raw.getByTestId(this._testid);
	}

	async focus() {
		await this.editable.focus();
	}
}

/** Тип аннотации о несостоявшемся флаше — по нему же проверяется, что она уже стоит. */
const FORCE_SAVE_ANNOTATION = "forceSave";

export class ArticleEditorPom extends EditorPom<CatalogPage> {
	constructor(page: CatalogPage) {
		super(page, "article-editor");
	}

	// The testid sits on the wrapper, which has no tabindex -- .focus() on it is a no-op. Focus
	// the contenteditable ProseMirror node itself: unlike click(), a DOM focus doesn't move the
	// caret, so a caret placed by a previous click (e.g. into a block property) stays put.
	override async focus() {
		await this.proseMirror.focus();
	}

	/**
	 * The caret at the very end of the article. Set through the editor, not a DOM range: prosemirror-view
	 * restores its own selection 20 ms after a focus, and a range set right after `focus()` could lose.
	 */
	async focusAtEnd() {
		await this._focusAt("end");
	}

	/** The caret right after the title's last letter. */
	async focusAtTitleEnd() {
		await this._focusAt("title-end");
	}

	private async _focusAt(place: "end" | "title-end") {
		// The editor bound to this very node: the global `window.debug.editor` can still be the one a
		// navigation has just taken off the page.
		await this.proseMirror.evaluate((node, place) => {
			const { editor } = node as HTMLElement & { editor: Editor };
			editor.commands.focus(place === "end" ? "end" : editor.state.doc.firstChild!.nodeSize - 1);
		}, place);
		await expect(this.proseMirror).toBeFocused();
	}

	bottom() {
		return this._page.raw.getByTestId("article-bottom");
	}

	// The testid sits on ContentEditor's wrapper; ProseMirror mounts its own contenteditable
	// node as a child of it, and DOM focus lands there, not on the wrapper. Only the direct child:
	// an open comment thread renders its own editors, ProseMirror too, deeper inside the article.
	get proseMirror(): Locator {
		// biome-ignore lint/plugin: SmallEditor and fragment editors have no common accessible role or name
		return this.editable.locator(":scope > .ProseMirror");
	}

	async markdown(): Promise<string> {
		const content = await this._page.currentArticleContent();
		return content.md;
	}

	async setMarkdown(markdown: string, opts?: SetMarkdownOpts) {
		const hasCursor = markdown.includes("(*)");
		// Reusing the same marker leaves identical content props, so React skips replacing the edited document.
		const cursorMarker = `${CURSOR_MARKER}${randomUUID()}`;
		// A direct write before the editor finishes mounting races its initial empty-content save.
		// Wait until the editor owns the article before replacing its Markdown.
		await expect(this.body).toBeVisible();
		await this.forceSave();

		const previousEditorDocument = hasCursor
			? await this._page.raw.evaluate(() => JSON.stringify(window.debug?.editor?.state.doc.toJSON()))
			: null;

		await this._page.evaluateOnApp(
			async ({ markdown, cursorMarker }) => {
				const app = await window.app!;
				const { catalogName, itemLogicPath } = window.debug.RouterPathProvider.parsePath(
					window.location.pathname,
				);
				const catalog = await app.wm.current().getContextlessCatalog(catalogName!);
				const article = catalog.findArticle(itemLogicPath!.join("/"), []);
				// Missing while the route is still settling — throwing hands it back to the retry.
				if (!article) throw new Error(`article not mounted yet: ${window.location.pathname}`);

				await article.updateContent(markdown.replaceAll("(*)", cursorMarker), true);
			},
			{ markdown, cursorMarker },
		);

		// Перерисовка запускается отдельной задачей, а не внутри evaluate выше: там она стартовала
		// до того, как ответ evaluate успевал уйти в playwright, и редкие прогоны падали с
		// "Execution context was destroyed" прямо на этом вызове.
		//
		// Ждём её по собственному флагу, а не общим `waitForLoad`. Тот проверяет «корень непустой и
		// лоадеров ноль», а сразу после планирования верно и то и другое: барьер возвращался за 2 мс,
		// до начала самой перерисовки, и она догоняла тест уже на клавишах. ProseMirror падал тогда
		// с «Applying a mismatched transaction» — команда строила транзакцию по одному документу, а
		// применялась она к другому, подменённому перерисовкой.
		//
		// Флаг ставится в `false` синхронно тем же evaluate, поэтому вхолостую барьер не проходит.
		// Сверка `!== false`, а не `=== true`: если контекст всё-таки пересоздался, флага нет вовсе,
		// и это тоже значит, что перерисовка позади.
		await this._page.raw.evaluate(() => {
			window.gxRefreshDone = false;
			setTimeout(() => {
				void Promise.resolve(window.refreshPage()).finally(() => {
					window.gxRefreshDone = true;
				});
			}, 0);
		});
		await this._page.raw.waitForFunction(() => window.gxRefreshDone !== false);
		await this._page.waitForLoad();

		if (hasCursor) {
			await expect
				.poll(() => this._page.raw.evaluate(() => JSON.stringify(window.debug?.editor?.state.doc.toJSON())))
				.not.toBe(previousEditorDocument);

			const cursorCoordinates = await this._page.raw.evaluate((cursorMarker) => {
				const editor = window.debug?.editor;
				if (!editor || editor.isDestroyed) return;

				let markerPosition: number | null = null;
				editor.state.doc.descendants((node, position) => {
					if (!node.isText || !node.text) return;
					const markerOffset = node.text.indexOf(cursorMarker);
					if (markerOffset !== -1) markerPosition = position + markerOffset;
				});
				if (markerPosition === null) return;

				editor.view.dispatch(editor.state.tr.delete(markerPosition, markerPosition + cursorMarker.length));
				editor.commands.setTextSelection(markerPosition);
				editor.view.focus();

				const coordinates = editor.view.coordsAtPos(markerPosition);
				return {
					x: (coordinates.left + coordinates.right) / 2,
					y: (coordinates.top + coordinates.bottom) / 2,
				};
			}, cursorMarker);
			if (cursorCoordinates) await this._page.raw.mouse.move(cursorCoordinates.x, cursorCoordinates.y);
		}

		if (!opts?.skipAssertMarkdownValid) {
			await this.assertMarkdownValid();
		}
	}

	/** The article itself: one text box, holding the title as its first line and the body under it. */
	get body(): Locator {
		return this._page.raw.getByRole("textbox", {
			name: "Main content area, start typing to enter text.",
		});
	}

	/** A selected block is drawn in a frame, an outline around its box; `block` is that box or anything in it. */
	async assertBlockSelected(block: Locator) {
		await expect.poll(() => this._isFramed(block), { message: "the block is drawn in a frame" }).toBe(true);
	}

	async assertBlockNotSelected(block: Locator) {
		await expect.poll(() => this._isFramed(block), { message: "the block is drawn without a frame" }).toBe(false);
	}

	private _isFramed(block: Locator): Promise<boolean> {
		return block.evaluate((element) => {
			const box = element.closest('[data-focusable="true"]') ?? element;
			return getComputedStyle(box).outlineStyle !== "none";
		});
	}

	/** Reloads the page and waits for the article to be back in the editor. */
	async reload() {
		await this._page.raw.reload({ waitUntil: "domcontentloaded" });
		await this._page.waitForLoad();
		await expect(this.body).toBeVisible();
	}

	/** The article's first line, which is its title. */
	get title(): Locator {
		return this.body.getByRole("paragraph").first();
	}

	/**
	 * Retypes the article's last paragraph — the whole body of a one-paragraph article.
	 *
	 * `setMarkdown` writes the file straight through the core, behind the app's command layer, so
	 * everything that refreshes on a command stays none the wiser. `GitIndexService` is one of those:
	 * its cached `git status` is what decides whether the publish panel asks for a diff at all, and
	 * the web build has no file watcher to correct it. Any scenario that goes on to look at git has
	 * to make its edit through the editor.
	 */
	async rewrite(text: string) {
		await this._waitForBody();
		// Triple-click takes that one paragraph. "Select all" would take the title with it, and
		// retyping the title makes the app reload the article out from under the typing.
		await this.body.getByRole("paragraph").last().click({ clickCount: 3 });
		await this.type(text);
		await this.forceSave();
	}

	/**
	 * The editor mounts with the title alone and fills the body in a tick later, so a click aimed at
	 * the body can land on the title instead. Waits until what is on disk is on screen.
	 */
	private async _waitForBody(): Promise<void> {
		const firstLine = (await this.markdown())
			.split("\n")
			.find((line) => line.trim())
			?.trim();
		if (firstLine) await expect(this.body.getByText(firstLine, { exact: true }).first()).toBeVisible();
	}

	async type(text: string) {
		await expect(this.proseMirror).toBeFocused();
		// 25ms/char: input rules run synchronously per keystroke, this only lets the event loop
		// breathe between keys. Must stay well below saveDebounceMs (500ms, core/ui-logic/timings.ts)
		// or the save debounce fires mid-typing.
		await this._page.raw.keyboard.type(text, { delay: 25 });
	}

	async press(keys: string) {
		for (const key of keys.split(" ")) {
			await this._page.raw.keyboard.press(key, { delay: 250 });
		}
	}

	async pasteHtml(html: string) {
		await this._page.raw.evaluate(async (h) => {
			const item = new ClipboardItem({
				"text/html": new Blob([h], { type: "text/html" }),
			});
			await navigator.clipboard.write([item]);
		}, html);
		await this.press("ControlOrMeta+V");
	}

	async pasteText(text: string) {
		await this._page.raw.evaluate(async (t) => {
			await navigator.clipboard.writeText(t);
		}, text);
		await this.press("ControlOrMeta+V");
	}

	/**
	 * Флашит несохранённое и ждёт конца записи — если на этой странице есть чем флашить.
	 *
	 * `window.debug.forceSave` вешает эффект рендерера статьи. У SmallEditor (фрагменты, навыки)
	 * его нет вовсе, и на странице без редактора тоже. Прежний `?.()` этот случай **молча
	 * проглатывал**: тест верил, что запись форсирована, и ждал её вслепую — так флакала
	 * `agent-skills`. Теперь несостоявшийся флаш видно в отчёте, а ждать обязано следующее
	 * утверждение, а не этот вызов.
	 */
	async forceSave() {
		const flushed = await this._page.raw.evaluate(async () => {
			const forceSave = window.debug?.forceSave;
			if (!forceSave) return false;
			await forceSave();
			return true;
		});

		if (flushed) return;

		// Аннотация одна на тест: forceSave зовут и внутри ретраев, а десяток одинаковых строк в
		// отчёте только прячет всё остальное.
		const annotations = test.info().annotations;
		if (annotations.some((a) => a.type === FORCE_SAVE_ANNOTATION)) return;
		annotations.push({
			type: FORCE_SAVE_ANNOTATION,
			description: "no flush hook on this page — nothing was forced",
		});
	}

	// Без ожидания editable, в отличие от assertMarkdownContains: этим методом проверяют и
	// markdown-режим, где WYSIWYG-редактора на странице нет по существу.
	async assertMarkdown(expected: string, opts?: AssertMdOpts) {
		await this.forceSave();

		if (!opts?.skipAssertMarkdownValid) {
			await this.assertMarkdownValid();
		}

		const stripLeadingTabs = (value: string) => value.replace(/^\t+/gm, "");

		let clean = expected.replace(/\(\*\)/g, "").trim();
		if (opts?.ignoreTabs) clean = stripLeadingTabs(clean);

		// The same race `assertMarkdownContains` polls through: the editor writes its content
		// asynchronously, so a single read can land before the command under test has. Saving inside
		// the loop is the half that matters — what is on disk is only as fresh as the last save, so a
		// read that repeats without one just re-reads the same stale file.
		await expect(async () => {
			await this.forceSave();
			let cleanedMd = (await this.markdown()).replace(/[ \t]+$/gm, "").trim();
			if (opts?.ignoreTabs) cleanedMd = stripLeadingTabs(cleanedMd);
			expect(cleanedMd).toBe(clean);
		}).toPass();
	}

	async assertMarkdownContains(expected: string | RegExp) {
		// Ждём тот редактор, которому принадлежит этот POM: после reload утверждение стартует
		// раньше, чем содержимое смонтировано, и forceSave ниже уходит в ещё не готовое приложение.
		// Именно editable, а не body: в контексте фрагмента поля статьи на странице нет.
		await expect(this.editable).toBeVisible();
		await this.forceSave();
		await this.assertMarkdownValid();
		const clean = expected instanceof RegExp ? expected : expected.replace(/\(\*\)/g, "").trim();
		// The editor writes its content asynchronously, so a single read races a paste or a command
		// that has not landed yet — poll until it settles.
		await expect(async () => {
			const md = (await this.markdown()).replace(/[ \t]+$/gm, "").trim();
			expected instanceof RegExp ? expect(md).toMatch(clean) : expect(md).toContain(clean);
		}).toPass();
	}

	async assertMarkdownValid() {
		await expect(this._page.raw.getByText("Gramax couldn’t read the Markdown structure")).not.toBeVisible();
	}

	async clickToolbar(button: ToolbarButton) {
		await this._waitForOverlaysClosed();
		const testId = toolbarIconMap[button];
		const toolbar = this._page.raw.getByTestId("editor-toolbar");
		await toolbar.getByTestId(testId).click();
	}

	/**
	 * Ожидание уходящего оверлея.
	 *
	 * Radix держит контент смонтированным, пока играет анимация ухода, и всё это время его слой
	 * забирает следующий pointer-event себе: клик по тулбару сразу после закрытия меню теряется.
	 * Это дефект самого ics-ui-kit, чинить его решено там, а не обходить в обёртке у нас, — значит
	 * до их релиза окно существует и тест обязан его переждать.
	 *
	 * Ждём по DOM, а не паузой: уходящий оверлей помечен `data-state="closed"` и исчезает, когда
	 * анимация доиграла.
	 */
	private async _waitForOverlaysClosed() {
		const overlays = this._page.raw
			.getByRole("menu", { includeHidden: true })
			.or(this._page.raw.getByRole("listbox", { includeHidden: true }));
		await expect
			.poll(() =>
				overlays.evaluateAll(
					(elements) => elements.filter((element) => element.getAttribute("data-state") === "closed").length,
				),
			)
			.toBe(0);
	}

	async hoverToolbar(button: ToolbarButton) {
		const testId = toolbarIconMap[button];
		const toolbar = this._page.raw.getByTestId("editor-toolbar");
		await toolbar.getByTestId(testId).hover();
	}
}

export class CommentEditorPom extends EditorPom {
	constructor(page: BaseSharedPage) {
		super(page, "comment-editor");
	}
}
