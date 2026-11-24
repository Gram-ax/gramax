import getMosaicStyles, {
	GALLERY_CELL,
	getMosaicAspectRatio,
	getMosaicScale,
} from "@ext/markdown/elements/gallery/logic/getMosaicStyles";

describe("getMosaicStyles", () => {
	test("places every item inside the scope in percents of the mosaic box", () => {
		const css = getMosaicStyles('[data-gallery="g1"]', [1, 1]);

		expect(css).toContain(`[data-gallery="g1"] ${GALLERY_CELL} :nth-child(1)`);
		expect(css).toContain(`[data-gallery="g1"] ${GALLERY_CELL} :nth-child(2)`);
		expect(css).toMatch(/:nth-child\(1\)\s*\{[^}]*left:\s*0%/);
		expect(css).toMatch(/:nth-child\(2\)\s*\{[^}]*top:\s*0%/);
	});

	test("keeps the box proportional to the mosaic", () => {
		expect(getMosaicStyles("s", [2])).toContain(
			"s [data-gallery-items] { width: calc(100% * var(--gallery-scale, 1)); aspect-ratio: 2; }",
		);
	});

	test("narrows the default scale when the mosaic does not fill the full width", () => {
		expect(parseFloat(getMosaicScale([9 / 16, 1, 1, 1]))).toBeLessThan(100);
		expect(getMosaicScale([2, 2])).toBe("100%");
	});

	test("reports the proportions of the whole mosaic", () => {
		expect(getMosaicAspectRatio([2])).toBe(2);
		expect(getMosaicAspectRatio([0.5])).toBeLessThan(1);
	});

	test("rounds only the corners of the items that touch the corners of the mosaic", () => {
		const css = getMosaicStyles("s", [16 / 9, 1, 1]);
		const radius = (index: number) =>
			css.match(new RegExp(`:nth-child\\(${index}\\) \\{[^}]*border-radius: ([^;]+);`))[1];

		expect(radius(1)).toBe("var(--gallery-radius) var(--gallery-radius) 0 0");
		expect(radius(2)).toBe("0 0 0 var(--gallery-radius)");
		expect(radius(3)).toBe("0 0 var(--gallery-radius) 0");
	});
});
