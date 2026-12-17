import { readFileSync } from "node:fs";
import { expect, type Locator, type Page } from "@playwright/test";
import { editorTest } from "@web/fixtures/editor.fixture";
import type { ArticleEditorPom } from "@web/pom/editor.pom";

const IMAGE_BYTES = readFileSync(new URL("./data/img.png", import.meta.url));

const item = (alt: string, width = 200) => `<image src="./img.png" alt="${alt}" width="${width}px" height="200px" />`;

const article = (open: string, width?: number) =>
	[
		"Before gallery",
		"",
		"Setup steps",
		"",
		open,
		item("A", width),
		"",
		item("B", width),
		"",
		item("C", width),
		"</gallery>",
		"",
		"After gallery",
	].join("\n");

const galleryMd = () => article("<gallery>");

// Wide slides keep the whole strip inside the viewport.
const carouselMd = () => article('<gallery view="carousel">', 400);

const gallery = (page: Page) => page.getByRole("figure", { name: "Gallery", exact: true });
const picture = (page: Page, alt: string) => page.getByRole("img", { name: alt, exact: true });

// The page is shared by a worker's tests and can come in scrolled; under the page header the block toolbar is covered.
const showGalleryBelowHeader = async (page: Page) => {
	await gallery(page).hover();
	await page.mouse.wheel(0, -10_000);
	await expect
		.poll(async () => (await gallery(page).boundingBox())?.y ?? 0, {
			message: "gallery sits below the page header",
		})
		.toBeGreaterThan(100);
};

// The block toolbar slides in after a selection; a click during the slide lands on whatever lies under it.
const clickToolbarButton = async (page: Page, name: string) => {
	const button = page.getByRole("button", { name, exact: true });
	await expect(button).toBeVisible();
	await page.evaluate(() =>
		Promise.all(
			document
				.getAnimations()
				// A scroll-driven animation (the text fade) never finishes in time.
				.filter((animation) => animation.timeline instanceof DocumentTimeline)
				.filter((animation) => animation.effect?.getTiming().iterations !== Number.POSITIVE_INFINITY)
				.map((animation) => animation.finished.catch(() => undefined)),
		),
	);
	await button.click();
};

const chooseImages = async (editor: ArticleEditorPom, page: Page, count: number) => {
	await editor.clickToolbar("semiBlocks");
	const [chooser] = await Promise.all([
		page.waitForEvent("filechooser"),
		page.getByRole("menuitemradio", { name: "Image", exact: true }).click(),
	]);
	await chooser.setFiles(
		Array.from({ length: count }, (_, index) => ({
			name: `photo-${index + 1}.png`,
			mimeType: "image/png",
			buffer: IMAGE_BYTES,
		})),
	);
};

// A copy from a page puts both flavours on the clipboard; a caption input takes the plain one.
const pasteRichText = async (editor: ArticleEditorPom, page: Page, html: string, text: string) => {
	await page.evaluate(
		([h, t]) =>
			navigator.clipboard.write([
				new ClipboardItem({
					"text/html": new Blob([h], { type: "text/html" }),
					"text/plain": new Blob([t], { type: "text/plain" }),
				}),
			]),
		[html, text],
	);
	await editor.press("ControlOrMeta+V");
};

const centerOffset = async (slide: Locator, frame: Locator) => {
	const [slideBox, frameBox] = await Promise.all([slide.boundingBox(), frame.boundingBox()]);
	if (!slideBox || !frameBox) return Number.POSITIVE_INFINITY;
	return Math.abs(slideBox.x + slideBox.width / 2 - (frameBox.x + frameBox.width / 2));
};

const expectCentered = (slide: Locator, frame: Locator) =>
	expect
		.poll(() => centerOffset(slide, frame), { message: "slide stands in the middle of the strip" })
		.toBeLessThan(2);

editorTest.use({
	files: {
		editor: {
			"untitled.md": "",
			"doc-root.yml": "syntax: xml\n",
			"img.png": Array.from(IMAGE_BYTES),
			"process.bpmn":
				'<?xml version="1.0" encoding="UTF-8"?>\n<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" id="Definitions_1" targetNamespace="http://bpmn.io/schema/bpmn">\n  <bpmn:process id="Process_1" isExecutable="false">\n    <bpmn:startEvent id="StartEvent_1" />\n  </bpmn:process>\n  <bpmndi:BPMNDiagram id="BPMNDiagram_1">\n    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="Process_1">\n      <bpmndi:BPMNShape id="StartEvent_1_di" bpmnElement="StartEvent_1">\n        <dc:Bounds x="152" y="102" width="36" height="36" />\n      </bpmndi:BPMNShape>\n    </bpmndi:BPMNPlane>\n  </bpmndi:BPMNDiagram>\n</bpmn:definitions>\n',
		},
	},
	firstEnter: false,
});

editorTest.describe("Gallery", () => {
	editorTest("inserts several chosen images as a gallery", async ({ editor, sharedPage }) => {
		await chooseImages(editor, sharedPage, 3);

		await expect(gallery(sharedPage).getByRole("img")).toHaveCount(3);
		await editor.assertMarkdownContains("<gallery>");
	});

	editorTest("keeps ten items and puts the rest below", async ({ editor, sharedPage }) => {
		await chooseImages(editor, sharedPage, 12);

		await expect(gallery(sharedPage).getByRole("img")).toHaveCount(10);
		await editor.assertMarkdownContains("</gallery>");
		const [, after] = (await editor.markdown()).split("</gallery>");
		expect(after.match(/!\[/g)).toHaveLength(2);
	});

	editorTest("switches the view from the toolbar", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(galleryMd());
		await showGalleryBelowHeader(sharedPage);
		await picture(sharedPage, "A").click();

		await clickToolbarButton(sharedPage, "View");
		await sharedPage.getByRole("menuitemradio", { name: "Carousel", exact: true }).click();
		await editor.assertMarkdownContains('<gallery view="carousel">');

		await showGalleryBelowHeader(sharedPage);
		await picture(sharedPage, "B").click();
		await clickToolbarButton(sharedPage, "View");
		await sharedPage.getByRole("menuitemradio", { name: "Mosaic", exact: true }).click();
		await editor.assertMarkdownContains("<gallery>");
	});

	editorTest(
		"renders and ungroups gallery images, and renders diagrams alongside images",
		async ({ editor, sharedPage, basePage }) => {
			await editor.setMarkdown(galleryMd());

			await editorTest.step("renders gallery markup as one block", async () => {
				await expect(gallery(sharedPage)).toHaveCount(1);
				for (const alt of ["A", "B", "C"])
					await expect.soft(gallery(sharedPage).getByRole("img", { name: alt })).toBeVisible();
			});

			await showGalleryBelowHeader(sharedPage);
			await picture(sharedPage, "A").click();

			await editorTest.step("a gallery image offers no turning inline", async () => {
				await expect(sharedPage.getByRole("button", { name: "Ungroup", exact: true })).toBeVisible();
				await expect
					.soft(sharedPage.getByRole("button", { name: "Block to inline image", exact: true }))
					.toHaveCount(0);
			});

			await editorTest.step("ungroups into separate images in the same order", async () => {
				await clickToolbarButton(sharedPage, "Ungroup");

				await expect(gallery(sharedPage)).toHaveCount(0);
				for (const alt of ["A", "B", "C"]) await expect(picture(sharedPage, alt)).toBeVisible();
				await editor.forceSave();
				const written = await editor.markdown();
				expect(written).not.toContain("<gallery");
				expect(written).toMatch(/!\[A\][\s\S]*!\[B\][\s\S]*!\[C\]/);
			});

			await editorTest.step("renders mermaid and BPMN alongside an image", async () => {
				await editor.setMarkdown(
					[
						"<gallery>",
						item("A"),
						"",
						"```mermaid",
						"graph TD",
						"  Start --> Finish",
						"```",
						"",
						'<bpmn path="./process.bpmn" />',
						"</gallery>",
						"",
						"After gallery",
					].join("\n"),
				);
				await expect(gallery(sharedPage).getByRole("img", { name: "A" })).toBeVisible();
				await expect.soft(sharedPage.getByText("After gallery", { exact: true })).toBeVisible();
				await expect.soft(basePage.modal).not.toBeVisible();
			});
		},
	);

	editorTest("writes the gallery caption", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(galleryMd());
		await showGalleryBelowHeader(sharedPage);
		await picture(sharedPage, "A").click();

		await clickToolbarButton(sharedPage, "Gallery caption");
		await sharedPage.keyboard.type("Catalog setup");

		await editor.assertMarkdownContains('<gallery title="Catalog setup">');
	});
});

editorTest.describe("Gallery carousel", () => {
	editorTest("hides Previous on the first slide and Next on the last", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(carouselMd());
		const previous = gallery(sharedPage).getByRole("button", { name: "Previous", exact: true });
		const next = gallery(sharedPage).getByRole("button", { name: "Next", exact: true });

		await expect(next).toBeVisible();
		await expect(previous).toHaveCount(0);
		await expectCentered(picture(sharedPage, "A"), gallery(sharedPage));

		await next.click();
		await expectCentered(picture(sharedPage, "B"), gallery(sharedPage));
		await next.click();
		await expectCentered(picture(sharedPage, "C"), gallery(sharedPage));

		await expect(next).toHaveCount(0);
		await expect(previous).toBeVisible();
	});

	editorTest("commenting a slide keeps the strip in place", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(carouselMd());
		await showGalleryBelowHeader(sharedPage);
		await gallery(sharedPage).getByRole("button", { name: "Next", exact: true }).click();
		const slide = picture(sharedPage, "B");
		await expectCentered(slide, gallery(sharedPage));
		await slide.click();

		await clickToolbarButton(sharedPage, "Leave a comment");
		await expect(sharedPage.getByRole("textbox", { name: "Leave a comment" }).first()).toBeVisible();

		expect(await centerOffset(slide, gallery(sharedPage)), "slide stays in the middle of the strip").toBeLessThan(
			2,
		);
	});

	editorTest("pastes text after the gallery and keeps the selected slide", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(carouselMd());
		await showGalleryBelowHeader(sharedPage);
		await picture(sharedPage, "A").click();

		await pasteRichText(editor, sharedPage, "<p>Pasted text</p>", "Pasted text");

		// biome-ignore lint/plugin: written on release before the rule, the element has no accessible name to select by yet
		await expect(gallery(sharedPage).locator("img")).toHaveCount(3);
		await editor.forceSave();
		const [beforeGallery, afterGallery] = (await editor.markdown()).split("</gallery>");
		expect(beforeGallery).not.toContain("Pasted");
		expect(afterGallery).toContain("Pasted text\n\nAfter gallery");
	});

	editorTest("pastes text into the gallery caption and keeps the slide", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(carouselMd());
		await showGalleryBelowHeader(sharedPage);
		await picture(sharedPage, "A").click();
		await clickToolbarButton(sharedPage, "Gallery caption");

		await pasteRichText(editor, sharedPage, "<p>Pasted <strong>bold</strong> text</p>", "Pasted bold text");

		// biome-ignore lint/plugin: written on release before the rule, the element has no accessible name to select by yet
		await expect(gallery(sharedPage).locator("img")).toHaveCount(3);
		// biome-ignore lint/plugin: written on release before the rule, the element has no accessible name to select by yet
		await expect(sharedPage.locator(".resource-caption:focus")).toHaveValue("Pasted bold text");
		await editor.forceSave();
		const markdown = await editor.markdown();
		expect(markdown).toContain('<gallery view="carousel" title="Pasted bold text">');
		expect(markdown.split("<gallery")[0]).not.toContain("Pasted");
	});
});
