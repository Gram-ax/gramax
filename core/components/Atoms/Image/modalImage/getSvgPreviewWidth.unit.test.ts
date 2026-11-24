import getSvgPreviewWidth from "@components/Atoms/Image/modalImage/getSvgPreviewWidth";

const WIDE = '<svg viewBox="0 0 800 200"></svg>';

describe("A preview takes its width from the drawing and from where it was opened", () => {
	test("a drawing opened from nowhere is half as large again, as far as the window allows", () => {
		expect(getSvgPreviewWidth(WIDE)).toBe("min(92dvw, 336dvh, 1200px)");
	});

	test("a drawing opened from the article is no narrower than it was there", () => {
		expect(getSvgPreviewWidth(WIDE, 692)).toBe("max(min(92dvw, 336dvh, 1200px), min(692px, 92dvw))");
	});

	test("a drawing without a viewBox leaves the width to its box", () => {
		expect(getSvgPreviewWidth('<svg width="100" height="50"></svg>', 692)).toBeUndefined();
	});
});
