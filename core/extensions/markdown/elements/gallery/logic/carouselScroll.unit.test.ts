import {
	getNearestSlide,
	getSlideScrollLeft,
	type SlideBox,
} from "@ext/markdown/elements/gallery/logic/carouselScroll";

const slides: SlideBox[] = [
	{ left: 100, width: 200 },
	{ left: 310, width: 400 },
	{ left: 720, width: 300 },
];

describe("carouselScroll", () => {
	test("picks the slide whose centre is closest to the centre of the view", () => {
		expect(getNearestSlide(slides, 0, 400)).toBe(0);
		expect(getNearestSlide(slides, 310, 400)).toBe(1);
		expect(getNearestSlide(slides, 700, 400)).toBe(2);
	});

	test("scrolls so the slide stands in the centre of the view", () => {
		expect(getSlideScrollLeft(slides[1], 400)).toBe(310);
	});
});
