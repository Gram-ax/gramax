import { expect, type Page } from "@playwright/test";
import { nextTempRepoName } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { changeBars, changeCounter, diffPanel, expandDeletions, seamIsDrawn } from "@web/utils/diffSeam";
import { hookCatalogPage } from "@web/utils/hookPages";
import { ARTICLE_TEXT, ARTICLE_TITLE, prepareLinkedCatalog, remoteCatalogUrl } from "../git/catalog-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const EDITED_TEXT = "Edited before comparing";
const REVISED_TEXT = "Revised after the second publish";
// Must differ from EDITED_TEXT: retyping published text yields no edit and no navigation panel.
const TOOLBAR_TEXT = "Edited before the toolbar entry";
const TOOLBAR_EDIT = " и правка перед входом из тулбара";
// Monaco always keeps two screen-reader `role="alert"` nodes while markdown is open.
const APP_ALERTS = '[role="alert"]:not(.monaco-alert)';
// Monaco picks keybindings by user agent (Windows here); `ControlOrMeta` on Mac sends Cmd+Z, which Monaco ignores.
const MONACO_UNDO = "Control+z";

/** Keep the container lookup in sync with `scrollToDiff`. */
const articleScroll = (page: Page, top?: number) =>
	page.evaluate((top) => {
		let node = document.querySelector(".ProseMirror")?.parentElement ?? null;
		for (; node; node = node.parentElement) {
			const { overflowY } = getComputedStyle(node);
			const scrollable = overflowY === "auto" || overflowY === "scroll";
			if (!scrollable || node.scrollHeight <= node.clientHeight) continue;
			if (top !== undefined) node.scrollTop = top;
			return node.scrollTop;
		}
		if (top !== undefined) window.scrollTo(0, top);
		return window.scrollY;
	}, top);

let catalogName: string;

test.describe("diff from the publish panel", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		const tempRepoName = nextTempRepoName(testInfo.workerIndex);
		catalogName = tempRepoName;
		await prepareLinkedCatalog(catalogPage, sharedPage, { name: catalogName });
		await catalogPage.git().closePublish();
	});

	// One test on purpose: the fixture navigates to "/" before each test and would reset diff mode.
	test("edit → publish panel → live diff → publish resets → close", async ({ catalogPage, sharedPage }) => {
		test.setTimeout(240_000);
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();

		const editor = new ArticleEditorPom(catalogPage);
		await editor.rewrite(EDITED_TEXT);
		await editor.assertMarkdownContains(EDITED_TEXT);

		const called: string[] = [];
		await sharedPage.exposeFunction("gxE2eCommand", (command: string) => called.push(command));
		// Navigation recreates `window.debug` and drops the listener: re-`listen()` before any
		// "command not called" check, or it passes vacuously.
		const listen = async () => {
			await sharedPage.evaluate(() => {
				// biome-ignore lint/suspicious/noExplicitAny: untyped app dev hook
				(window as any).debug.onCommand((command: string) => (window as any).gxE2eCommand(command));
			});
			called.length = 0;
		};
		await listen();
		const article = editor.proseMirror;
		// Inserted past the edited paragraph in one transaction: Enter or paste would touch the rewrite's range
		// within the history group delay, and one undo below would then revert the rewrite as well.
		await sharedPage.evaluate(() => {
			// biome-ignore lint/suspicious/noExplicitAny: untyped app dev hook
			const editor = (window as any).debug.editor;
			const paragraphs = Array.from({ length: 40 }, (_, index) => ({
				type: "paragraph",
				content: [{ type: "text", text: `Абзац ${index + 1} для прокрутки перед сравнением.` }],
			}));
			editor.commands.insertContentAt(editor.state.doc.content.size, paragraphs);
		});
		await article.click();
		await sharedPage.keyboard.press("End");
		await sharedPage.keyboard.type(" абв");
		// Scroll with the wheel, not `scrollTop`: assigning fights the smooth scroll restore of
		// `useArticleScrollPosition` and the article jumps to the end.
		await article.hover();
		await sharedPage.mouse.wheel(0, 600);
		let previousScroll = -1;
		await expect
			.poll(async () => {
				const current = await articleScroll(sharedPage);
				const settled = current > 0 && current === previousScroll;
				previousScroll = current;
				return settled;
			})
			.toBe(true);
		// The model selection survives focus moving to the publish panel; the DOM selection does not.
		const position = async () => ({
			from: await sharedPage.evaluate(
				// biome-ignore lint/suspicious/noExplicitAny: untyped app dev hook
				() => (window as any).debug.editor.state.selection.from as number,
			),
			markdown: await editor.markdown(),
			scrollTop: await articleScroll(sharedPage),
		});
		// The publish panel narrows the column and the browser's scroll anchoring adjusts
		// `scrollTop`, so compare the paragraph in the middle of the viewport instead.
		const anchor = () =>
			sharedPage.evaluate(() => {
				let node = document.querySelector(".ProseMirror")?.parentElement ?? null;
				for (; node; node = node.parentElement) {
					const { overflowY } = getComputedStyle(node);
					const scrollable = overflowY === "auto" || overflowY === "scroll";
					if (!scrollable || node.scrollHeight <= node.clientHeight) continue;
					break;
				}
				const box = (node ?? document.documentElement).getBoundingClientRect();
				const middle = box.top + (node?.clientHeight ?? window.innerHeight) / 2;
				// Not elementFromPoint: the column is narrower than the container, so a point may hit the margin.
				const block =
					Array.from(document.querySelectorAll<HTMLElement>(".ProseMirror > *")).find((candidate) => {
						const rect = candidate.getBoundingClientRect();
						return (
							rect.top <= middle && rect.bottom > middle && (candidate.textContent ?? "").trim() !== ""
						);
					}) ?? null;
				if (!block) return null;
				return {
					text: (block.textContent ?? "").trim().slice(0, 40),
					top: Math.round(block.getBoundingClientRect().top),
				};
			});
		await editor.assertMarkdownContains("абв");
		const positionBefore = await position();
		const anchorBefore = await anchor();
		expect(anchorBefore, "a paragraph sits in the middle of the screen").not.toBeNull();
		await expect.poll(() => called.includes("article/updateContent")).toBe(true);
		called.length = 0;

		const git = catalogPage.git();
		await git.openPublish();
		await expect(git.publishTab.getByText(ARTICLE_TITLE, { exact: true })).toBeVisible({ timeout: 60_000 });

		await expect(diffPanel(sharedPage)).toBeVisible({ timeout: 60_000 });
		// Inline highlights and deleted blocks are decoration elements with no role of their own.
		await expect(
			// biome-ignore lint/plugin: written on release before the rule, the element has no accessible name to select by yet
			article
				.locator(".diff-inline-inserted, .diff-inline-replaced, .diff-deleted-block, .diff-inline-deleted")
				.first(),
		).toBeAttached();
		expect(called).not.toContain("page/getPageData");
		const positionAfter = await position();
		expect(positionAfter).toEqual(positionBefore);
		const anchorAfter = await anchor();
		expect(anchorAfter?.text).toBe(anchorBefore?.text);
		expect(Math.abs((anchorAfter?.top ?? 0) - (anchorBefore?.top ?? 0))).toBeLessThanOrEqual(24);
		await article.click();
		await sharedPage.keyboard.press("ControlOrMeta+z");
		await expect.poll(() => editor.markdown()).not.toBe(positionBefore.markdown);
		await expect(changeBars(sharedPage).first()).toBeVisible();
		// The seed paragraph A was replaced completely: one deletion seam and one insertion.
		const counter = changeCounter(sharedPage);
		await expect(async () => {
			if (!(await counter.textContent())?.includes("/ 2")) await sharedPage.keyboard.press("ControlOrMeta+z");
			await expect(counter).toContainText("/ 2", { timeout: 2_000 });
		}).toPass({ timeout: 20_000 });

		await git.publish("e2e: publish the compared article");
		await git.assertNothingToPublish();
		await expect(changeBars(sharedPage)).toHaveCount(0);

		await catalogPage.git().closePublish();
		await expect(diffPanel(sharedPage)).toHaveCount(0);
		await expect.poll(() => sharedPage.evaluate(() => new URL(location.href).searchParams.get("diff"))).toBeNull();

		await editor.rewrite(TOOLBAR_TEXT);
		await expect.poll(() => called.includes("article/updateContent")).toBe(true);
		called.length = 0;
		await sharedPage.getByTestId("tb-diff-toggler").click();
		await expect(diffPanel(sharedPage)).toBeVisible({ timeout: 60_000 });
		await expect(sharedPage.getByTestId("tb-diff-toggler")).toHaveAttribute("data-state", "on");
		await expect.poll(() => sharedPage.evaluate(() => new URL(location.href).searchParams.get("diff"))).toBeNull();
		await sharedPage.getByTestId("tb-diff-toggler").click();
		await expect(diffPanel(sharedPage)).toHaveCount(0);
		await expect(sharedPage.getByTestId("tb-diff-toggler")).toHaveAttribute("data-state", "off");
		await expect.poll(() => sharedPage.evaluate(() => new URL(location.href).searchParams.get("diff"))).toBeNull();
		expect(called).not.toContain("page/getPageData");

		await catalogPage.goto(`${remoteCatalogUrl(catalogName)}?diff=1&oldScope=HEAD`);
		await catalogPage.waitForLoad();
		await expect(editor.editable).toBeVisible({ timeout: 60_000 });
		await expect(diffPanel(sharedPage)).toBeVisible({ timeout: 60_000 });

		// Needs three commits: the opened revision must have a parent.
		await catalogPage.git().closePublish();
		await git.openPublish();
		await git.publish("e2e: publish once more for the revision");
		await git.assertNothingToPublish();
		await catalogPage.git().closePublish();
		await editor.rewrite(REVISED_TEXT);
		await editor.assertMarkdownContains(REVISED_TEXT);
		await listen();

		const prose = editor.proseMirror;
		await sharedPage.getByTestId("tb-history").click();
		// The revision list item exposes no role or test id; it belongs to the revisions feature.
		// biome-ignore lint/plugin: written on release before the rule, the element has no accessible name to select by yet
		const revisions = sharedPage.locator('[data-qa="qa-revision-item"]');
		await expect(revisions.nth(1)).toBeVisible({ timeout: 60_000 });
		// Items are labeled by article title, not commit message, and indices shift: probe them in turn.
		const showsEdited = () => sharedPage.getByText(EDITED_TEXT).first().isVisible();
		const pathname = () => sharedPage.evaluate(() => decodeURIComponent(location.pathname));
		const clickRevision = async (index: number) => {
			if (!(await revisions.nth(index).isVisible())) await sharedPage.getByTestId("tb-history").click();
			await revisions.nth(index).click();
		};
		let openedRevision = false;
		for (let index = 1; index <= 3 && !openedRevision; index++) {
			if (
				!(await revisions
					.nth(index)
					.isVisible()
					.catch(() => false))
			)
				break;
			await clickRevision(index);
			openedRevision = await expect
				.poll(showsEdited, { timeout: 10_000 })
				.toBe(true)
				.then(
					() => true,
					() => false,
				);
		}
		expect(openedRevision, "the revision list has a publish with the text before the last edit").toBe(true);
		await expect.poll(pathname).toContain(":commit-");
		await expect.poll(() => sharedPage.evaluate(() => new URL(location.href).searchParams.get("diff"))).toBe("1");
		await expect(sharedPage.getByText(REVISED_TEXT)).toHaveCount(0);
		expect(called).not.toContain("article/updateContent");

		await sharedPage.keyboard.press("Escape");
		await clickRevision(0);
		await expect(prose).toContainText(REVISED_TEXT, { timeout: 60_000 });
		await expect(prose).toHaveAttribute("contenteditable", "true");
		await expect.poll(pathname).not.toContain(":commit-");
		await expect.poll(() => sharedPage.evaluate(() => new URL(location.href).searchParams.get("scope"))).toBeNull();
		await prose.click();
		await sharedPage.keyboard.press("End");
		await sharedPage.keyboard.type(TOOLBAR_EDIT);
		// Not waiting for a command: the `onCommand` listener did not survive the navigations above.
		await editor.forceSave();

		await sharedPage.getByTestId("tb-diff-toggler").click();
		await expect(diffPanel(sharedPage)).toBeVisible({ timeout: 60_000 });
		await sharedPage.getByRole("button", { name: "Source text" }).click();
		// biome-ignore lint/plugin: written on release before the rule, the element has no accessible name to select by yet
		await expect(sharedPage.locator(".monaco-diff-editor")).toBeVisible({ timeout: 60_000 });
		// Monaco renders lines in spans with invisible separators between them.
		const squash = (text: string) => text.replace(/[\s\u00a0\u200b-\u200f\u2060\ufeff]+/g, "");
		await expect
			.poll(async () =>
				squash(
					await sharedPage.evaluate(
						() => document.querySelector(".monaco-diff-editor .editor.modified")?.textContent ?? "",
					),
				),
			)
			.toContain(squash(TOOLBAR_EDIT));
		// biome-ignore lint/plugin: written on release before the rule, the element has no accessible name to select by yet
		await expect(sharedPage.locator(APP_ALERTS)).toHaveCount(0);
		await sharedPage.getByRole("button", { name: "Source text" }).click();
		await expect(editor.proseMirror).toBeVisible({
			timeout: 60_000,
		});
		await expect(diffPanel(sharedPage)).toBeVisible({ timeout: 60_000 });
		// biome-ignore lint/plugin: written on release before the rule, the element has no accessible name to select by yet
		await expect(sharedPage.locator(APP_ALERTS)).toHaveCount(0);
		await sharedPage.getByTestId("tb-diff-toggler").click();
		await expect(diffPanel(sharedPage)).toHaveCount(0);

		await catalogPage.goto(`${remoteCatalogUrl(catalogName)}?mode=markdown`);
		await catalogPage.waitForLoad();
		// Monaco's panes expose no roles of their own.
		// biome-ignore lint/plugin: written on release before the rule, the element has no accessible name to select by yet
		const monaco = sharedPage.locator(".monaco-editor").first();
		await expect(monaco).toBeVisible({ timeout: 60_000 });
		await listen();
		// Widget `textContent` also includes styles and the deleted-lines view zone.
		const monacoText = (root: string) =>
			sharedPage.evaluate((selector) => {
				const lines = document
					.querySelector(selector)
					?.querySelectorAll(".view-lines:not([monaco-view-zone]) .view-line");
				return Array.from(lines ?? [])
					.map((line) => line.textContent ?? "")
					.join("\n");
			}, root);
		// biome-ignore lint/plugin: written on release before the rule, the element has no accessible name to select by yet
		await monaco.locator(".view-lines").click();
		await sharedPage.keyboard.press("ControlOrMeta+End");
		await sharedPage.keyboard.type(" markdown-edit");
		await expect.poll(() => monacoText(".monaco-editor")).toContain("markdown-edit");

		await sharedPage.getByTestId("tb-diff-toggler").click();
		// biome-ignore lint/plugin: written on release before the rule, the element has no accessible name to select by yet
		await expect(sharedPage.locator(".monaco-diff-editor")).toBeVisible({ timeout: 60_000 });
		expect(called).not.toContain("page/getPageData");
		const modifiedText = () => monacoText(".monaco-diff-editor .editor.modified");
		await expect.poll(modifiedText).toContain("markdown-edit");

		// biome-ignore lint/plugin: written on release before the rule, the element has no accessible name to select by yet
		await sharedPage.locator(".monaco-diff-editor .editor.modified .view-lines:not([monaco-view-zone])").click();
		await sharedPage.keyboard.type(" zz-probe");
		await expect.poll(modifiedText).toContain("zz-probe");
		await expect
			.poll(async () => {
				await sharedPage.keyboard.press(MONACO_UNDO);
				return modifiedText();
			})
			.not.toContain("markdown-edit");

		await sharedPage.getByTestId("tb-diff-toggler").click();
		// biome-ignore lint/plugin: written on release before the rule, the element has no accessible name to select by yet
		await expect(sharedPage.locator(".monaco-diff-editor")).toHaveCount(0);
		// biome-ignore lint/plugin: written on release before the rule, the element has no accessible name to select by yet
		await expect(sharedPage.locator(".monaco-editor").first()).toBeVisible({ timeout: 60_000 });
		expect(called).not.toContain("page/getPageData");
	});

	test("a deleted image is shown from the old revision", async ({ catalogPage, sharedPage }) => {
		const svg =
			'<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="#4caf50"/></svg>';
		await catalogPage.createFileTree(sharedPage, { [catalogName]: { "pic.svg": svg } });
		// On web, status comes from the git index; a file written outside the app needs `add`.
		await sharedPage.evaluate(async (catalogName) => {
			const app = await window.app!;
			const commands = await window.debug.commands();
			await commands.versionControl.addAll.do({
				catalogName,
				ctx: await app.contextFactory.fromWeb({ language: "ru" }),
			});
		}, catalogName);
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();
		const editor = new ArticleEditorPom(catalogPage);
		await editor.setMarkdown(`${ARTICLE_TEXT}\n\n![](./pic.svg)\n`);
		await expect(sharedPage.getByTestId("image")).toBeVisible({ timeout: 60_000 });

		const git = catalogPage.git();
		await git.publish("e2e: publish the article with an image");
		await git.assertNothingToPublish();
		await catalogPage.git().closePublish();

		const commands: string[] = [];
		await sharedPage.exposeFunction("gxE2eResourceCommand", (command: string) => commands.push(command));
		await sharedPage.evaluate(() => {
			// biome-ignore lint/suspicious/noExplicitAny: untyped app dev hook
			(window as any).debug.onCommand((command: string) => (window as any).gxE2eResourceCommand(command));
		});
		await sharedPage.getByTestId("image").click();
		await sharedPage.keyboard.press("Delete");
		await expect(sharedPage.getByTestId("image")).toHaveCount(0);
		await expect.poll(() => commands.includes("article/updateContent")).toBe(true);

		const newer =
			'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="40"><rect width="200" height="40" fill="#f44336"/></svg>';
		await catalogPage.createFileTree(sharedPage, { [catalogName]: { "pic.svg": newer } });
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();

		await git.openPublish();
		// A zero-height marker is never `toBeVisible`.
		await expect.poll(() => seamIsDrawn(sharedPage), { timeout: 60_000 }).toBe(true);
		expect(await expandDeletions(sharedPage)).toBeGreaterThan(0);
		// Old content is marked only by its class, and an image with an empty alt has no role.
		// biome-ignore lint/plugin: written on release before the rule, the element has no accessible name to select by yet
		const image = editor.proseMirror.locator(".diff-deleted-block img").first();
		await expect(image).toBeVisible({ timeout: 60_000 });
		await expect
			.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0))
			.toBe(true);
		expect(await image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(120);
		await catalogPage.git().closePublish();
	});
});
