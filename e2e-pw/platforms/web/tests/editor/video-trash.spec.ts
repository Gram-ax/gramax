import { expect, type Page } from "@playwright/test";
import { gotoWhenReady } from "@utils/navigation";
import { readVideo } from "@utils/videoPlayer";
import { videoTest } from "@web/fixtures/video.fixture";
import CatalogPage from "@web/pom/catalog.page";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { VideoBlockPom } from "@web/pom/video-block.pom";
import { LFS_POINTER, TEN_SECONDS, WEBM } from "@web/utils/videoFiles";
import { fileExists, filesUnder, readBytes, readFile } from "@web/utils/workspaceFiles";

videoTest.use({
	files: {
		editor: {
			"untitled.md": "",
			"other.md": "---\ntitle: Other\n---\n",
			"doc-root.yml": "syntax: xml\n",
			"clip.webm": Array.from(TEN_SECONDS),
			"pointer.mp4": LFS_POINTER,
			video: {
				"first.md": "---\ntitle: First\n---\n",
				"second.md": "---\ntitle: Second\n---\n",
			},
		},
		elsewhere: {
			"doc-root.yml": "syntax: xml\n",
			"target.md": "---\ntitle: Target\n---\n",
		},
	},
});

type BringCommand = { do: (...args: unknown[]) => Promise<unknown> };
type HeldBring = { reached: boolean; release: () => void };
type PageWithHeldBring = { commands: { article: { video: { bring: BringCommand } } }; heldBring?: HeldBring };

/** Stops the next copy of a video file into another article before it starts, until `releaseBring`. */
const holdBring = (page: Page) =>
	page.evaluate(() => {
		const scope = window as unknown as PageWithHeldBring;
		const command = scope.commands.article.video.bring;
		const bring = command.do;
		let resume: () => void;
		const resumed = new Promise<void>((resolve) => (resume = resolve));
		const held: HeldBring = {
			reached: false,
			release: () => {
				command.do = bring;
				resume();
			},
		};
		command.do = (...args) => {
			held.reached = true;
			return resumed.then(() => bring.apply(command, args));
		};
		scope.heldBring = held;
	});

const expectBringHeld = (page: Page) =>
	expect
		.poll(() => page.evaluate(() => (window as unknown as PageWithHeldBring).heldBring?.reached), {
			message: "the copy of the file waits to start",
		})
		.toBe(true);

/** Lets the held copy go on. A page outlives its test, so a copy left held would stop every later one. */
const releaseBring = (page: Page) =>
	page.evaluate(() => {
		const scope = window as unknown as PageWithHeldBring;
		scope.heldBring?.release();
		delete scope.heldBring;
	});

videoTest.afterEach(async ({ sharedPage }) => {
	await releaseBring(sharedPage);
});

/** Another tab of the browser on an article, with its editor ready. */
const openTab = async (page: Page, baseURL: string, path: string) => {
	const tab = await page.context().newPage();
	await gotoWhenReady(tab, baseURL + path);
	const catalogPage = new CatalogPage(tab, baseURL);
	await catalogPage.waitForLoad();
	const editor = new ArticleEditorPom(catalogPage);
	await expect(editor.body).toBeVisible();
	return { tab, editor };
};

videoTest.describe("Video block file in the trash", () => {
	videoTest(
		"a deleted video block takes its file with it, and an undo brings both back",
		async ({ editor, sharedPage, videoBlock }) => {
			await videoBlock.selectEmpty(editor);
			await videoBlock.chooseFile({ name: "clip.webm", mimeType: "video/webm", buffer: WEBM });
			await editor.assertMarkdownContains('path="./untitled.webm"');
			expect(await fileExists(sharedPage, "editor/untitled.webm")).toBe(true);

			await sharedPage.getByText("After video", { exact: true }).click();
			await editor.press("Home ArrowUp Delete");
			await editor.assertMarkdown("After video");
			await expect.poll(() => fileExists(sharedPage, "editor/untitled.webm")).toBe(false);

			await editor.press("ControlOrMeta+z");
			await editor.assertMarkdownContains('path="./untitled.webm"');
			await expect.poll(() => fileExists(sharedPage, "editor/untitled.webm")).toBe(true);
			expect(await readBytes(sharedPage, "editor/untitled.webm")).toEqual(WEBM);
		},
	);

	videoTest(
		"a deleted block takes a file the article had before this session, and an undo brings it back",
		async ({ editor, sharedPage }) => {
			await editor.setMarkdown('<video path="./clip.webm" />\n\nAfter video(*)');

			await editor.press("Home ArrowUp Delete");
			await editor.assertMarkdown("After video");
			await expect.poll(() => fileExists(sharedPage, "editor/clip.webm")).toBe(false);

			await editor.press("ControlOrMeta+z");
			await editor.assertMarkdownContains('path="./clip.webm"');
			await expect.poll(() => fileExists(sharedPage, "editor/clip.webm")).toBe(true);
			expect(await readBytes(sharedPage, "editor/clip.webm")).toEqual(TEN_SECONDS);
		},
	);

	videoTest(
		"a file chosen for a block with a file takes the old one away, and an undo brings it back",
		async ({ editor, sharedPage, videoBlock }) => {
			await editor.setMarkdown('<video path="./clip.webm" />\n\n(*)After video');
			await editor.press("ArrowUp");

			await videoBlock.chooseFile({ name: "clip.webm", mimeType: "video/webm", buffer: WEBM });

			await editor.assertMarkdownContains('path="./untitled.webm"');
			await expect.poll(() => fileExists(sharedPage, "editor/clip.webm")).toBe(false);

			await sharedPage.getByText("After video", { exact: true }).click();
			await editor.press("ControlOrMeta+z");
			await editor.assertMarkdownContains('path="./clip.webm"');
			await expect.poll(() => fileExists(sharedPage, "editor/clip.webm")).toBe(true);
			await expect.poll(() => fileExists(sharedPage, "editor/untitled.webm")).toBe(false);
		},
	);

	videoTest("a block switched to a link takes its file away", async ({ editor, sharedPage, videoBlock }) => {
		await editor.setMarkdown('<video path="./clip.webm" />\n\n(*)After video');
		await editor.press("ArrowUp");

		await videoBlock.enterLink("https://youtu.be/dQw4w9WgXcQ");

		await editor.assertMarkdownContains('path="https://youtu.be/dQw4w9WgXcQ"');
		await expect.poll(() => fileExists(sharedPage, "editor/clip.webm")).toBe(false);
	});

	videoTest(
		"a link typed and left with Escape is taken, and a field left unchanged changes nothing",
		async ({ editor, sharedPage, videoBlock }) => {
			await editor.setMarkdown('<video path="./clip.webm" />\n\n(*)After video');
			await editor.press("ArrowUp");
			await videoBlock.linkButton.click();
			await expect(videoBlock.linkField).toHaveValue("./clip.webm");
			await videoBlock.linkField.press("Escape");
			await expect(videoBlock.linkField).toBeHidden();
			await editor.assertMarkdown('<video path="./clip.webm" />\n\nAfter video');

			await sharedPage.getByText("After video", { exact: true }).click();
			await editor.press("Home ArrowUp");
			await videoBlock.linkButton.click();
			await videoBlock.linkField.fill("https://youtu.be/dQw4w9WgXcQ");
			await videoBlock.linkField.press("Escape");

			await editor.assertMarkdownContains('path="https://youtu.be/dQw4w9WgXcQ"');
			await expect.poll(() => fileExists(sharedPage, "editor/clip.webm")).toBe(false);
		},
	);

	videoTest(
		"a file two blocks show stays while one of them is left, and goes with the last",
		async ({ editor, sharedPage, videoBlock }) => {
			await editor.setMarkdown('<video path="./clip.webm" />\n\n<video path="./clip.webm" />\n\nAfter video(*)');

			await editor.press("Home ArrowUp Delete");
			await editor.assertMarkdown('<video path="./clip.webm" />\n\nAfter video');
			await expect
				.poll(() => readVideo(videoBlock.player("clip.webm"), (element) => element.duration === 10))
				.toBe(true);
			expect(await readBytes(sharedPage, "editor/clip.webm")).toEqual(TEN_SECONDS);
			expect(await filesUnder(sharedPage, ".workspace/trash")).toEqual([]);

			await sharedPage.getByText("After video", { exact: true }).click();
			await editor.press("Home ArrowUp Delete");
			await editor.assertMarkdown("After video");
			await expect.poll(() => fileExists(sharedPage, "editor/clip.webm")).toBe(false);
		},
	);

	videoTest(
		"a new video does not take the name of a file in the trash",
		async ({ editor, sharedPage, videoBlock }) => {
			await videoBlock.selectEmpty(editor);
			await videoBlock.chooseFile({ name: "clip.webm", mimeType: "video/webm", buffer: WEBM });
			await editor.assertMarkdownContains('path="./untitled.webm"');
			await sharedPage.getByText("After video", { exact: true }).click();
			await editor.press("Home ArrowUp Delete");
			await editor.assertMarkdown("After video");
			await expect.poll(() => fileExists(sharedPage, "editor/untitled.webm")).toBe(false);

			// Not `selectEmpty` again: a page read of the markdown the editor was last given keeps its document.
			await editor.setMarkdown('<video path="" />\n\nAfter video(*)');
			await editor.press("Home ArrowUp");
			await videoBlock.chooseFile({ name: "clip.webm", mimeType: "video/webm", buffer: TEN_SECONDS });

			const saved = /<video path="\.\/(untitled[^"]*\.webm)"/;
			await editor.assertMarkdownContains(saved);
			const [, name] = (await editor.markdown()).match(saved);
			expect(name).not.toBe("untitled.webm");
			expect(await readBytes(sharedPage, `editor/${name}`)).toEqual(TEN_SECONDS);
			expect(await filesUnder(sharedPage, ".workspace/trash")).toHaveLength(1);
		},
	);

	videoTest(
		"a block copied into another article takes a copy of its file there, and the first keeps its own",
		async ({ catalogPage, editor, sharedPage }) => {
			await editor.setMarkdown('<video path="./clip.webm" />\n\nAfter video(*)');
			await editor.press("Home ArrowUp ControlOrMeta+c");

			await catalogPage.navItem("Other").click();
			await expect(sharedPage).toHaveURL(/\/other$/);
			await editor.focusAtEnd();
			await editor.press("ControlOrMeta+v");

			await editor.assertMarkdownContains('path="./other.webm"');
			expect(await readBytes(sharedPage, "editor/other.webm")).toEqual(TEN_SECONDS);
			expect(await readBytes(sharedPage, "editor/clip.webm")).toEqual(TEN_SECONDS);
			expect(await readFile(sharedPage, "editor/untitled.md")).toContain('path="./clip.webm"');
		},
	);

	videoTest(
		"a block pasted into another article shows its save while its file is copied there",
		async ({ catalogPage, editor, sharedPage }) => {
			await editor.setMarkdown('<video path="./clip.webm" />\n\nAfter video(*)');
			await editor.press("Home ArrowUp ControlOrMeta+c");
			await catalogPage.navItem("Other").click();
			await expect(sharedPage).toHaveURL(/\/other$/);
			await holdBring(sharedPage);

			await editor.focusAtEnd();
			await editor.press("ControlOrMeta+v");

			const saveStatus = sharedPage.getByTestId("save-status");
			await expectBringHeld(sharedPage);
			await expect(saveStatus).toHaveAttribute("data-state", "saving");
			await releaseBring(sharedPage);
			await editor.assertMarkdownContains('path="./other.webm"');
			await expect(saveStatus).toHaveAttribute("data-state", "saved");
		},
	);

	videoTest(
		"a block cut and pasted into another article takes its file there",
		async ({ catalogPage, editor, sharedPage }) => {
			await editor.setMarkdown('<video path="./clip.webm" />\n\nAfter video(*)');

			await editor.press("Home ArrowUp ControlOrMeta+x");
			await editor.assertMarkdown("After video");
			await expect.poll(() => fileExists(sharedPage, "editor/clip.webm")).toBe(false);

			await catalogPage.navItem("Other").click();
			await expect(sharedPage).toHaveURL(/\/other$/);
			await editor.focusAtEnd();
			await editor.press("ControlOrMeta+v");

			await editor.assertMarkdownContains('path="./other.webm"');
			await expect.poll(() => fileExists(sharedPage, "editor/other.webm")).toBe(true);
			expect(await readBytes(sharedPage, "editor/other.webm")).toEqual(TEN_SECONDS);
			expect(await fileExists(sharedPage, "editor/clip.webm")).toBe(false);
		},
	);
});

videoTest.describe("Video block with a path to no video file", () => {
	// The catalog itself, the costliest of the paths that name no video file: which paths those are is
	// registerVideoResource.unit's (`isCatalogVideoPath`), and the trash takes them all the same way.
	const PATH = "..";
	const ARTICLE = "video/first";
	const catalogFiles = [
		"editor/doc-root.yml",
		"editor/untitled.md",
		"editor/other.md",
		"editor/clip.webm",
		"editor/video/first.md",
		"editor/video/second.md",
	];

	const linkBlockTo = async (page: Page, editor: ArticleEditorPom, videoBlock: VideoBlockPom, link: string) => {
		await page.getByText("After video", { exact: true }).click();
		await editor.press("Home ArrowUp");
		await videoBlock.enterLink(link);
		await editor.assertMarkdownContains(`path="${link}"`);
	};

	for (const action of ["replaced by a link", "deleted"] as const)
		videoTest(
			`a block linked to "${PATH}" takes nothing to the trash when it is ${action}`,
			async ({ catalogPage, editor, sharedPage, videoBlock }) => {
				await catalogPage.navItem("First").click();
				await expect(sharedPage).toHaveURL(/\/first$/);
				await editor.setMarkdown('<video path="" />\n\nAfter video(*)');
				await linkBlockTo(sharedPage, editor, videoBlock, PATH);

				if (action === "deleted") {
					await sharedPage.getByText("After video", { exact: true }).click();
					await editor.press("Home ArrowUp Delete");
					await editor.assertMarkdown("After video");
				} else await linkBlockTo(sharedPage, editor, videoBlock, "https://youtu.be/dQw4w9WgXcQ");
				await expect.poll(() => readFile(sharedPage, `editor/${ARTICLE}.md`)).not.toContain(`path="${PATH}"`);

				for (const file of catalogFiles) expect.soft(await fileExists(sharedPage, file), file).toBe(true);
				expect.soft(await filesUnder(sharedPage, ".workspace/trash")).toEqual([]);
			},
		);
});

videoTest.describe("Video block pasted again", () => {
	videoTest(
		"a block cut in one tab and pasted into its article in another brings its file back and plays",
		async ({ baseURL, editor, sharedPage }) => {
			await editor.setMarkdown('<video path="./clip.webm" />\n\nAfter video(*)');
			await editor.press("Home ArrowUp ControlOrMeta+x");
			await editor.assertMarkdown("After video");
			await expect.poll(() => fileExists(sharedPage, "editor/clip.webm")).toBe(false);
			await expect.poll(() => readFile(sharedPage, "editor/untitled.md")).not.toContain("clip.webm");

			const other = await openTab(sharedPage, baseURL!, "/-/-/-/-/editor/untitled");
			try {
				await other.editor.focusAtEnd();
				await other.editor.press("ControlOrMeta+v");

				await other.editor.assertMarkdownContains('path="./clip.webm"');
				await expect.poll(() => fileExists(sharedPage, "editor/clip.webm")).toBe(true);
				const pasted = new VideoBlockPom(other.tab);
				const player = pasted.player("clip.webm");
				await expect.poll(() => readVideo(player, (element) => element.duration === 10)).toBe(true);
			} finally {
				await other.tab.close();
			}
		},
	);

	videoTest(
		"a block pasted as HTML lands without a path and says so, and the file of its name stays",
		async ({ editor, sharedPage }) => {
			await editor.setMarkdown("After video(*)");

			await editor.pasteHtml('<video-react-component path="./clip.webm"></video-react-component>');

			const alert = sharedPage.getByRole("alertdialog");
			await expect(alert.getByText("The video was pasted without its file", { exact: true })).toBeVisible();
			await alert.getByRole("button", { name: "Okay", exact: true }).click();
			await editor.assertMarkdownContains("<video />");
			expect(await editor.markdown()).not.toContain("clip.webm");
			expect(await readBytes(sharedPage, "editor/clip.webm")).toEqual(TEN_SECONDS);
		},
	);

	videoTest(
		"blocks copied in another workspace are pasted without a path under one alert, and the file of their name stays",
		async ({ editor, sharedPage }) => {
			await editor.setMarkdown('<video path="./clip.webm" />\n\nAfter video(*)');
			await editor.press("Home ArrowUp");
			const copied = await editor.proseMirror.evaluate((element) => {
				const clipboard = new DataTransfer();
				element.dispatchEvent(
					new ClipboardEvent("copy", { clipboardData: clipboard, bubbles: true, cancelable: true }),
				);
				return clipboard.getData("text/gramax");
			});
			const elsewhere = JSON.parse(copied);
			elsewhere.source.origin.workspace = `${elsewhere.source.origin.workspace}-elsewhere`;
			elsewhere.data = [...elsewhere.data, ...elsewhere.data];

			await editor.focusAtEnd();
			await editor.proseMirror.evaluate((element, gramax) => {
				const clipboard = new DataTransfer();
				clipboard.setData("text/gramax", gramax);
				element.dispatchEvent(
					new ClipboardEvent("paste", { clipboardData: clipboard, bubbles: true, cancelable: true }),
				);
			}, JSON.stringify(elsewhere));

			const alert = sharedPage.getByRole("alertdialog");
			await expect(alert.getByText("The video was pasted without its file", { exact: true })).toBeVisible();
			await editor.assertMarkdownContains("<video />\n\n<video />");
			await expect(alert).toHaveCount(1);
			await alert.getByRole("button", { name: "Okay", exact: true }).click();
			await expect(alert).toHaveCount(0);
			expect((await editor.markdown()).match(/clip\.webm/g)).toHaveLength(1);
			expect(await readBytes(sharedPage, "editor/clip.webm")).toEqual(TEN_SECONDS);
		},
	);

	videoTest(
		"a cut video another catalog cannot take is pasted there without a path, and an undo brings it back",
		async ({ baseURL, editor, sharedPage }) => {
			await editor.setMarkdown('<video path="./pointer.mp4" />\n\nAfter video(*)');
			await editor.press("Home ArrowUp ControlOrMeta+x");
			await editor.assertMarkdown("After video");
			await expect.poll(() => fileExists(sharedPage, "editor/pointer.mp4")).toBe(false);

			const target = await openTab(sharedPage, baseURL!, "/-/-/-/-/elsewhere/target");
			try {
				await target.editor.focusAtEnd();
				await target.editor.press("ControlOrMeta+v");

				const alert = target.tab.getByRole("alertdialog");
				await expect(alert.getByText("The video was pasted without its file", { exact: true })).toBeVisible();
				await alert.getByRole("button", { name: "Okay", exact: true }).click();
				await expect(alert).toBeHidden();
				await target.editor.assertMarkdownContains("<video />");
				expect(await target.editor.markdown()).not.toContain("pointer");
				expect((await filesUnder(sharedPage, "elsewhere")).sort()).toEqual([
					"elsewhere/doc-root.yml",
					"elsewhere/target.md",
				]);
			} finally {
				await target.tab.close();
			}

			await editor.press("ControlOrMeta+z");
			await editor.assertMarkdownContains('path="./pointer.mp4"');
			await expect.poll(() => fileExists(sharedPage, "editor/pointer.mp4")).toBe(true);
			expect(await readFile(sharedPage, "editor/pointer.mp4")).toBe(LFS_POINTER);
		},
	);
});
