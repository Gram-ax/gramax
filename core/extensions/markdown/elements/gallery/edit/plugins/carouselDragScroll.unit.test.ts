import {
	getEdgeSpeed,
	isWithinReach,
	MAX_EDGE_SPEED,
} from "@ext/markdown/elements/gallery/edit/plugins/carouselDragScroll";

const box = { left: 100, right: 900, top: 100, bottom: 400 };

describe("getEdgeSpeed", () => {
	test("scrolls back near the left edge and forward near the right edge", () => {
		expect(getEdgeSpeed(box, 110)).toBeLessThan(0);
		expect(getEdgeSpeed(box, 890)).toBeGreaterThan(0);
	});

	test("speeds up smoothly towards the edge", () => {
		expect(getEdgeSpeed(box, 880)).toBeGreaterThan(getEdgeSpeed(box, 840));
		expect(getEdgeSpeed(box, 840)).toBeLessThan(MAX_EDGE_SPEED / 2);
	});

	test("keeps full speed past the edge", () => {
		expect(getEdgeSpeed(box, 900)).toBeCloseTo(MAX_EDGE_SPEED);
		expect(getEdgeSpeed(box, 1000)).toBeCloseTo(MAX_EDGE_SPEED);
		expect(getEdgeSpeed(box, 20)).toBeCloseTo(-MAX_EDGE_SPEED);
	});

	test("stays still in the middle", () => {
		expect(getEdgeSpeed(box, 500)).toBe(0);
	});
});

describe("isWithinReach", () => {
	test("reaches a carousel from its side while level with it", () => {
		expect(isWithinReach(box, 1000, 250)).toBe(true);
		expect(isWithinReach(box, 500, 250)).toBe(true);
	});

	test("ignores a pointer above, below or far aside", () => {
		expect(isWithinReach(box, 500, 50)).toBe(false);
		expect(isWithinReach(box, 500, 450)).toBe(false);
		expect(isWithinReach(box, 1200, 250)).toBe(false);
	});
});
