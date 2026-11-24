import getGalleryItemRatio, { getCarouselRatio } from "@ext/markdown/elements/gallery/logic/getGalleryItemRatio";

describe("getGalleryItemRatio", () => {
	test("uses the natural size of an image", () => {
		expect(getGalleryItemRatio({ width: "1200px", height: "600px" })).toBe(2);
	});

	test("uses the cropped part of an image", () => {
		expect(getGalleryItemRatio({ width: "1000px", height: "1000px", crop: { x: 0, y: 0, w: 50, h: 100 } })).toBe(
			0.5,
		);
	});

	test("treats a regular video link as landscape", () => {
		expect(getGalleryItemRatio({ path: "https://youtu.be/xyz" })).toBeCloseTo(16 / 9);
	});

	test("treats a shorts link as portrait", () => {
		expect(getGalleryItemRatio({ path: "https://www.youtube.com/shorts/xyz" })).toBeCloseTo(9 / 16);
	});

	test("uses the dimensions of an uploaded portrait video", () => {
		expect(getGalleryItemRatio({ path: "./clip.webm", width: "1080px", height: "1920px" })).toBeCloseTo(9 / 16);
	});

	test("uses the dimensions of an uploaded landscape video", () => {
		expect(getGalleryItemRatio({ path: "./clip.mp4", width: "960px", height: "400px" })).toBe(2.4);
	});

	test("falls back to a square when the size is unknown", () => {
		expect(getGalleryItemRatio({ width: null, height: null })).toBe(1);
		expect(getGalleryItemRatio({ width: "100px", height: "0px" })).toBe(1);
	});
});

describe("getCarouselRatio", () => {
	test("fits the widest item", () => {
		expect(getCarouselRatio([1, 1.5])).toBe(1.5);
	});

	test("keeps the stage between 4:3 and 16:9", () => {
		expect(getCarouselRatio([9 / 16, 1])).toBeCloseTo(4 / 3);
		expect(getCarouselRatio([3])).toBeCloseTo(16 / 9);
	});
});
