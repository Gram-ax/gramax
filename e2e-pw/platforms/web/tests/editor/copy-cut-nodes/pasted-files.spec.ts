import { expect } from "@playwright/test";
import { editorTest } from "@web/fixtures/editor.fixture";

editorTest.use({
	firstEnter: false,
	files: {
		editor: {
			"doc-root.yml": "syntax: xml\n",
			"untitled.md": "",
			"second.md": "---\ntitle: Second\n---\n\ntarget\n",
		},
	},
});

const PICTURE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="red"/></svg>`;
const DRAWIO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="211px" height="101px" viewBox="-0.5 -0.5 211 101" content="&lt;mxfile&gt;&lt;/mxfile&gt;"><rect x="0" y="20" width="120" height="60"/></svg>`;

const REPORT_PDF = "%PDF-1.4 report";

// Pictures load only once they near the viewport: the one below this never did.
const SCREENS_OF_TEXT = Array.from({ length: 80 }, (_, i) => `Paragraph ${i + 1}`).join("\n\n");
const FRAGMENT = `start(*)\n\n${SCREENS_OF_TEXT}\n\n![](./far.svg)\n\n<drawio path="./scheme.svg" width="211px" height="101px"/>\n`;

editorTest.describe("Files of a pasted fragment", () => {
	editorTest.beforeEach(async ({ basePage, sharedPage }) => {
		await basePage.createFileTree(sharedPage, {
			editor: { "far.svg": PICTURE_SVG, "scheme.svg": DRAWIO_SVG, "report.pdf": REPORT_PDF },
		});
	});

	editorTest(
		"come along when the fragment is cut and pasted into another article",
		async ({ editor, catalogPage, sharedPage, basePage }) => {
			await editor.setMarkdown(FRAGMENT);
			await editor.press("ControlOrMeta+A ControlOrMeta+X");
			// Leaving reloads the page, which would cut the deletion short.
			await expect
				.poll(() =>
					Promise.all([
						basePage.fileExists(sharedPage, "editor/far.svg"),
						basePage.fileExists(sharedPage, "editor/scheme.svg"),
					]),
				)
				.toEqual([false, false]);

			await catalogPage.goto("/-/-/-/-/editor/second");
			await catalogPage.raw.getByText("target").click();
			await editor.press("End Enter ControlOrMeta+V");

			await editor.assertMarkdownContains("![](./far.svg)");
			await editor.assertMarkdownContains('<drawio path="./scheme.svg"');
			// The cut sent the originals to the trash, so the copies took their names back.
			await expect(() =>
				basePage.assertFileTree(sharedPage, { editor: { "far.svg": PICTURE_SVG, "scheme.svg": DRAWIO_SVG } }),
			).toPass();
		},
	);

	editorTest(
		"an attached file comes along with the fragment",
		async ({ editor, catalogPage, sharedPage, basePage }) => {
			await editor.setMarkdown("start(*)\n\nsee [report](./report.pdf)\n");
			await editor.press("ControlOrMeta+A ControlOrMeta+X");
			await expect.poll(() => basePage.fileExists(sharedPage, "editor/report.pdf")).toBe(false);

			await catalogPage.goto("/-/-/-/-/editor/second");
			await catalogPage.raw.getByText("target").click();
			await editor.press("End Enter ControlOrMeta+V");

			await editor.assertMarkdownContains("[report](./report.pdf)");
			await expect(() => basePage.assertFileTree(sharedPage, { editor: { "report.pdf": REPORT_PDF } })).toPass();
		},
	);

	editorTest(
		"a lone picture goes to other apps as a picture and into Gramax with its caption and file",
		async ({ editor, catalogPage, sharedPage }) => {
			await editor.setMarkdown(
				'start(*)\n\n<image src="./far.svg" title="Red square" width="40px" height="40px"/>\n',
			);
			await editor.body.getByRole("img").first().click();
			await editor.press("ControlOrMeta+C");
			await expect
				.poll(() => sharedPage.evaluate(async () => (await navigator.clipboard.read())[0]?.types ?? []))
				.toContain("image/png");

			await catalogPage.goto("/-/-/-/-/editor/second");
			await catalogPage.raw.getByText("target").click();
			await editor.press("End Enter ControlOrMeta+V");

			await editor.assertMarkdownContains('![](./far-2.svg "Red square")');
		},
	);

	editorTest("are copied anew on every paste", async ({ editor, sharedPage, basePage }) => {
		await editor.setMarkdown(FRAGMENT);
		await editor.press("ControlOrMeta+A ControlOrMeta+C ControlOrMeta+End ControlOrMeta+V");

		await editor.assertMarkdownContains("![](./far-2.svg)");
		await basePage.assertFileTree(sharedPage, { editor: { "far.svg": PICTURE_SVG, "far-2.svg": PICTURE_SVG } });
	});

	editorTest(
		"a file gone since copying leaves its element out, and a window names the file",
		async ({ editor, catalogPage, sharedPage, basePage }) => {
			// The picture below never loads, so the copy has no bytes of it to carry: only a file that did load survives its deletion.
			await editor.setMarkdown(
				`start(*)\n\n${SCREENS_OF_TEXT}\n\n![](./far.svg)\n\nsee [report](./report.pdf) here\n`,
			);
			await editor.press("ControlOrMeta+A ControlOrMeta+C");
			await basePage.deleteFile(sharedPage, "editor/far.svg");
			await basePage.deleteFile(sharedPage, "editor/report.pdf");

			await catalogPage.goto("/-/-/-/-/editor/second");
			await catalogPage.raw.getByText("target").click();
			await editor.press("End Enter ControlOrMeta+V");

			const dialog = catalogPage.raw.getByRole("dialog");
			await expect(dialog.getByText(/Не все файлы вставлены|Some files were not pasted/)).toBeVisible();
			await expect(dialog.getByRole("code").filter({ hasText: "far.svg" })).toBeVisible();
			await expect(dialog.getByRole("code").filter({ hasText: "report.pdf" })).toBeVisible();
			await editor.assertMarkdownContains("see report here");
			const markdown = await editor.markdown();
			expect(markdown).not.toContain("far.svg");
			expect(markdown).not.toContain("report.pdf");
		},
	);

	editorTest(
		"undo while the files are still on their way takes the paste back",
		async ({ editor, sharedPage, basePage }) => {
			type Held = { gxRelease?: () => void; gxAnswered?: boolean };
			await sharedPage.evaluate(() => {
				const w = window as unknown as Held & {
					commands: { article: { resource: { copy: { do: (params: unknown) => Promise<unknown> } } } };
				};
				const command = w.commands.article.resource.copy;
				const original = command.do.bind(command);
				command.do = async (params: unknown) => {
					const result = await original(params);
					await new Promise<void>((resolve) => {
						w.gxRelease = resolve;
					});
					w.gxAnswered = true;
					return result;
				};
			});
			await editor.setMarkdown(FRAGMENT);
			await editor.press("ControlOrMeta+A ControlOrMeta+C ControlOrMeta+End ControlOrMeta+V ControlOrMeta+z");
			await sharedPage.evaluate(() => (window as unknown as Held).gxRelease());
			await expect.poll(() => sharedPage.evaluate(() => (window as unknown as Held).gxAnswered)).toBe(true);

			// The copies made for the paste go back to the trash, and the fragment never lands.
			await expect.poll(() => basePage.fileExists(sharedPage, "editor/far-2.svg")).toBe(false);
			await editor.assertMarkdownContains("![](./far.svg)");
			expect(await editor.markdown()).not.toContain("far-2.svg");
		},
	);
});
