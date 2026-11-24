import { describe, expect, test } from "bun:test";
import path from "path";
import { ICON_SIZE } from "./dmg";

const tauriDir = path.join(import.meta.dir, "../../../apps/tauri/src-tauri");

const pngSize = async (file: string) => {
	const ihdr = new DataView(await Bun.file(file).slice(16, 24).arrayBuffer());
	return { width: ihdr.getUint32(0), height: ihdr.getUint32(4) };
};

const dmgConfig = async () => (await Bun.file(path.join(tauriDir, "tauri.conf.json")).json()).bundle.macOS.dmg;

describe("dmg window", () => {
	test("background covers the window, its @2x copy is twice as large", async () => {
		const dmg = await dmgConfig();
		const background = path.join(tauriDir, dmg.background);
		const x1 = await pngSize(background);
		const x2 = await pngSize(background.replace(/\.png$/, "@2x.png"));

		expect(x1.width).toBeGreaterThanOrEqual(dmg.windowSize.width);
		expect(x1.height).toBeGreaterThanOrEqual(dmg.windowSize.height);
		expect(x2).toEqual({ width: x1.width * 2, height: x1.height * 2 });
	});

	test("app and Applications icons fit in the window", async () => {
		const dmg = await dmgConfig();
		const half = ICON_SIZE / 2;

		for (const { x, y } of [dmg.appPosition, dmg.applicationFolderPosition]) {
			expect(x).toBeGreaterThanOrEqual(half);
			expect(x).toBeLessThanOrEqual(dmg.windowSize.width - half);
			expect(y).toBeGreaterThanOrEqual(half);
			expect(y).toBeLessThanOrEqual(dmg.windowSize.height - half);
		}
	});
});
