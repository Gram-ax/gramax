// Renders background.svg into background.png and background@2x.png, the DMG window background.
// Chromium, not sips: sips drops the radial gradients and the mask of this picture.
import { chromium } from "playwright";

const dir = import.meta.dir;
const svg = await Bun.file(`${dir}/background.svg`).text();
const [, width, height] = svg.match(/width="(\d+)" height="(\d+)"/) ?? [];

const browser = await chromium.launch();
for (const [scale, name] of [
	[1, "background.png"],
	[2, "background@2x.png"],
] as const) {
	const page = await browser.newPage({
		viewport: { width: Number(width), height: Number(height) },
		deviceScaleFactor: scale,
	});
	await page.goto(`file://${dir}/background.svg`);
	await page.screenshot({ path: `${dir}/${name}` });
	await page.close();
}
await browser.close();
