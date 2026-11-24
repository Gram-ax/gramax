import { expect } from "@playwright/test";
import { editorTest } from "@web/fixtures/editor.fixture";

const IMAGES = [
	{ name: "tall", width: 1200, height: 3000, window: { width: 1280, height: 720 } },
	// The size of the diagrams in the issue; in a window wider in proportion, a width-only cap lets it overflow vertically.
	{ name: "wide diagram", width: 2999, height: 1768, window: { width: 1920, height: 880 } },
];

editorTest.describe("Image lightbox", () => {
	for (const { name, width, height, window } of IMAGES) {
		editorTest(`opens a ${name} image fitted to the window`, async ({ editor, sharedPage }) => {
			const initialViewport = sharedPage.viewportSize();
			await sharedPage.setViewportSize(window);
			try {
				await sharedPage.evaluate(
					async ({ width, height }) => {
						const canvas = document.createElement("canvas");
						canvas.width = width;
						canvas.height = height;
						const context = canvas.getContext("2d");
						context.fillStyle = "#4a90d9";
						context.fillRect(0, 0, width, height);
						const blob = await new Promise<Blob>((resolve) => canvas.toBlob(resolve, "image/png"));
						await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
					},
					{ width, height },
				);
				await editor.press("ControlOrMeta+V");

				const image = sharedPage.getByTestId("image").getByRole("img");
				await image.dblclick();

				const lightboxImage = sharedPage
					.getByRole("dialog", { name: "Image", exact: true })
					.getByRole("img", { name: "Image", exact: true });
				await expect(lightboxImage).toBeVisible();
				await expect
					.poll(() => lightboxImage.evaluate((img: HTMLImageElement) => img.naturalHeight))
					.toBe(height);

				await expect
					.poll(async () => {
						const box = await lightboxImage.boundingBox();
						return (
							box.x >= 0 &&
							box.y >= 0 &&
							box.x + box.width <= window.width &&
							box.y + box.height <= window.height
						);
					})
					.toBe(true);
			} finally {
				await sharedPage.setViewportSize(initialViewport);
			}
		});
	}
});
