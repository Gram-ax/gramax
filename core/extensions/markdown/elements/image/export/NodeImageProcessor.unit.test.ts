/** @jest-environment node */
import { initBackendModules } from "@app/resolveModule/backend";
import Path from "@core/FileProvider/Path/Path";
import type ResourceManager from "@core/Resource/ResourceManager";
import { NodeImageProcessor } from "@ext/markdown/elements/image/export/NodeImageProcessor";

const WEBP = Buffer.from("UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=", "base64");

const imageOf = (content: Buffer, pngOrJpegOnly: boolean) =>
	NodeImageProcessor.getImageByPath({
		path: new Path("./shot.webp"),
		resourceManager: { getContent: async () => content } as unknown as ResourceManager,
		defaultValue: 600,
		pngOrJpegOnly,
	});

describe("An image read for an export", () => {
	beforeAll(() => initBackendModules());

	test("is re-encoded as PNG when the export takes PNG or JPEG only", async () => {
		const { imageBuffer, size } = await imageOf(WEBP, true);

		expect(NodeImageProcessor.isPngOrJpeg(imageBuffer)).toBe(true);
		expect(size).toEqual({ width: 1, height: 1 });
	});

	test("keeps its own format otherwise", async () => {
		expect((await imageOf(WEBP, false)).imageBuffer).toEqual(WEBP);
	});
});
