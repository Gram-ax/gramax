import getCarouselStyles, { MAX_SLIDE_WIDTH } from "@ext/markdown/elements/gallery/logic/getCarouselStyles";
import { GALLERY_CELL } from "@ext/markdown/elements/gallery/logic/getMosaicStyles";

const slideWidths = (css: string) =>
	[...css.matchAll(/:nth-child\((\d+)\) \{ width: ([\d.]+)cqw; \}/g)].map((match) => Number(match[2]));

describe("getCarouselStyles", () => {
	test("gives the widest slide the full slide width and keeps the others proportional", () => {
		const css = getCarouselStyles("s", [9 / 16, 16 / 9]);

		expect(css).toContain(`{ height: ${+(MAX_SLIDE_WIDTH / (16 / 9)).toFixed(4)}cqw; }`);
		expect(slideWidths(css)[1]).toBeCloseTo(MAX_SLIDE_WIDTH);
		expect(slideWidths(css)[0]).toBeCloseTo((MAX_SLIDE_WIDTH * (9 / 16)) / (16 / 9));
	});

	test("never makes a slide wider than the slide width", () => {
		const css = getCarouselStyles("s", [4, 1]);

		expect(Math.max(...slideWidths(css))).toBeCloseTo(MAX_SLIDE_WIDTH);
	});

	test("centres the first and the last slides", () => {
		const css = getCarouselStyles('[data-gallery="g"]', [9 / 16, 16 / 9]);
		const [first, last] = slideWidths(css);

		expect(css).toContain(
			`[data-gallery="g"] [data-gallery-items] { padding-inline: ${+((100 - first) / 2).toFixed(4)}cqw ${+((100 - last) / 2).toFixed(4)}cqw; }`,
		);
		expect(css).toContain(`[data-gallery="g"] ${GALLERY_CELL} :nth-child(2)`);
	});
});
