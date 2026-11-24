import layoutMosaic, { type MosaicRect } from "@ext/markdown/elements/gallery/logic/layoutMosaic";

const WIDTH = 1000;
const SPACING = 4;
const WIDE = 16 / 9;
const SQUARE = 1;
const NARROW = 9 / 16;

const layout = (ratios: number[]) => layoutMosaic(ratios, { width: WIDTH, spacing: SPACING });

const overlaps = (a: MosaicRect, b: MosaicRect) =>
	a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const rows = (rects: MosaicRect[]) => {
	const byY = new Map<number, MosaicRect[]>();
	rects.forEach((rect) => byY.set(rect.y, [...(byY.get(rect.y) ?? []), rect]));
	return [...byY.values()];
};

describe("layoutMosaic", () => {
	test("returns empty layout for no items", () => {
		expect(layout([]).items).toEqual([]);
	});

	test("stretches a single item to full width keeping its ratio", () => {
		const { items, height } = layout([2]);

		expect(items).toEqual([{ x: 0, y: 0, width: WIDTH, height: 500 }]);
		expect(height).toBe(500);
	});

	test("stacks two similar wide items top and bottom", () => {
		const [first, second] = layout([1.8, 1.8]).items;

		expect(first.x).toBe(0);
		expect(second.x).toBe(0);
		expect(first.width).toBe(WIDTH);
		expect(second.y).toBe(first.height + SPACING);
	});

	test("puts two squares side by side with equal widths", () => {
		const [first, second] = layout([SQUARE, SQUARE]).items;

		expect(first.y).toBe(second.y);
		expect(first.width).toBe(second.width);
		expect(second.x).toBe(first.width + SPACING);
	});

	test("puts a narrow first item of three on the left, others stacked on the right", () => {
		const [left, top, bottom] = layout([NARROW, SQUARE, SQUARE]).items;

		expect(left.height).toBe(top.height + SPACING + bottom.height);
		expect(top.x).toBe(left.width + SPACING);
		expect(bottom.x).toBe(top.x);
	});

	test("puts a wide first item of three on top, others in a row below", () => {
		const [top, left, right] = layout([WIDE, SQUARE, SQUARE]).items;

		expect(top.width).toBe(WIDTH);
		expect(left.y).toBe(top.height + SPACING);
		expect(right.y).toBe(left.y);
		expect(right.x + right.width).toBe(WIDTH);
	});

	test("puts a wide first item of four on top, three below", () => {
		const [top, ...others] = layout([WIDE, SQUARE, SQUARE, SQUARE]).items;

		expect(top.width).toBe(WIDTH);
		expect(new Set(others.map((rect) => rect.y))).toEqual(new Set([top.height + SPACING]));
	});

	test("puts a narrow first item of four on the left, three stacked on the right", () => {
		const [left, ...others] = layout([NARROW, SQUARE, SQUARE, SQUARE]).items;

		expect(new Set(others.map((rect) => rect.x))).toEqual(new Set([left.width + SPACING]));
		const last = others[others.length - 1];
		expect(last.y + last.height).toBe(left.height);
	});

	test.each([5, 6, 7, 8, 9, 10])("lays out %i items in full-width rows of at most four", (count) => {
		const ratios = Array.from({ length: count }, (_, index) => [WIDE, SQUARE, NARROW][index % 3]);
		const { items } = layout(ratios);

		expect(items).toHaveLength(count);
		rows(items).forEach((row) => {
			expect(row.length).toBeLessThanOrEqual(4);
			const last = row[row.length - 1];
			expect(last.x + last.width).toBe(WIDTH);
		});
	});

	test.each([13, 20])("lays out %i items over the limit in rows of three", (count) => {
		const { items } = layout(Array.from({ length: count }, () => SQUARE));

		expect(items).toHaveLength(count);
		rows(items).forEach((row) => expect(row.length).toBeLessThanOrEqual(3));
	});

	test("uses row layout for a very wide item among a few", () => {
		const { items } = layout([3.5, SQUARE, SQUARE]);

		rows(items).forEach((row) => {
			const last = row[row.length - 1];
			expect(last.x + last.width).toBe(WIDTH);
		});
	});

	test.each([
		[[WIDE, NARROW]],
		[[NARROW, WIDE, SQUARE]],
		[[SQUARE, NARROW, WIDE, WIDE]],
		[[WIDE, WIDE, NARROW, SQUARE, SQUARE, WIDE, NARROW]],
		[Array.from({ length: 10 }, () => NARROW)],
	])("keeps items inside bounds without overlaps for %j", (ratios) => {
		const { items, width, height } = layout(ratios);

		items.forEach((rect, index) => {
			expect(rect.x).toBeGreaterThanOrEqual(0);
			expect(rect.y).toBeGreaterThanOrEqual(0);
			expect(rect.width).toBeGreaterThan(0);
			expect(rect.height).toBeGreaterThan(0);
			expect(rect.x + rect.width).toBeLessThanOrEqual(width);
			expect(rect.y + rect.height).toBeLessThanOrEqual(height);
			items.slice(index + 1).forEach((other) => expect(overlaps(rect, other)).toBe(false));
		});
		expect(width).toBeLessThanOrEqual(WIDTH);
	});

	test("treats unknown ratios as squares", () => {
		expect(layout([0, Number.NaN])).toEqual(layout([SQUARE, SQUARE]));
	});
});
