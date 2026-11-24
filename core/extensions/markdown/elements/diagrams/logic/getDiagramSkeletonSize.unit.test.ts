import getDiagramSkeletonSize from "@ext/markdown/elements/diagrams/logic/getDiagramSkeletonSize";

const column = { columnWidth: 780, fontSize: 16 };
const padding = 2 * 0.8 * 16;

describe("Skeleton of a diagram while it loads", () => {
	test("a wide diagram takes the column, its picture shrinks by the card padding", () => {
		const size = getDiagramSkeletonSize({ width: 780, height: 96, fillsColumn: true, ...column });

		expect(size.width).toBe(780);
		expect(size.height).toBeCloseTo(((780 - padding) * 96) / 780 + padding);
	});

	test("a small diagram that fills the column keeps the picture's own height plus the padding", () => {
		const size = getDiagramSkeletonSize({ width: 205, height: 70, fillsColumn: true, ...column });

		expect(size).toEqual({ width: 780, height: 70 + padding });
	});

	test("a diagram that does not fill the column hugs its picture", () => {
		const size = getDiagramSkeletonSize({ width: 205, height: 70, fillsColumn: false, ...column });

		expect(size).toEqual({ width: 205 + padding, height: 70 + padding });
	});

	test("a saved scale sets the card width, the picture fills the card", () => {
		const size = getDiagramSkeletonSize({ width: 780, height: 96, scale: 50, fillsColumn: true, ...column });

		expect(size.width).toBe(390);
		expect(size.height).toBeCloseTo(((390 - padding) * 96) / 780 + padding);
	});

	test("a saved width in pixels is the card width", () => {
		const size = getDiagramSkeletonSize({ width: 780, height: 96, scale: "400px", fillsColumn: true, ...column });

		expect(size.width).toBe(400);
		expect(size.height).toBeCloseTo(((400 - padding) * 96) / 780 + padding);
	});
});
