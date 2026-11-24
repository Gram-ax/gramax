import { arrowHead, cylinderPaths, labelRadius, roundedPath } from "./geometry";
import { CYLINDER_CAP } from "./tokens";

describe("Diagram geometry", () => {
	test("round a corner by the arc, along both runs", () => {
		expect(
			roundedPath(
				[
					[0, 0],
					[0, 100],
					[100, 100],
				],
				12,
			),
		).toBe("M0 0 L0 88 Q0 100 12 100 L100 100");
	});

	test("never take more than half of a short run for a corner", () => {
		expect(
			roundedPath(
				[
					[0, 0],
					[0, 10],
					[100, 10],
				],
				12,
			),
		).toBe("M0 0 L0 5 Q0 10 5 10 L100 10");
	});

	test("draw a straight line as it is", () => {
		expect(
			roundedPath([
				[0, 0],
				[50, 0],
			]),
		).toBe("M0 0 L50 0");
	});

	test("round a label into a pill, but not past 10 px", () => {
		expect(labelRadius(14)).toBe(7);
		expect(labelRadius(40)).toBe(10);
	});

	test("draw a cylinder in its box, the top rim over the body", () => {
		const { body, rim } = cylinderPaths({ x: 0, y: 0, width: 80, height: 40 });

		expect(body).toBe(
			`M0 ${CYLINDER_CAP}A40 ${CYLINDER_CAP} 0 0 1 80 ${CYLINDER_CAP}V35A40 ${CYLINDER_CAP} 0 0 1 0 35Z`,
		);
		expect(rim).toBe(`M0 ${CYLINDER_CAP}A40 ${CYLINDER_CAP} 0 0 0 80 ${CYLINDER_CAP}`);
	});

	test("make every head at least 7 px across the line, as the chevron is", () => {
		const across = (d: string) => {
			const radius = /a([\d.]+)/.exec(d);
			if (radius) return 2 * Number(radius[1]);
			const ys = (d.match(/-?[\d.]+/g) ?? []).map(Number).filter((_, index) => index % 2 === 1);
			return Math.max(...ys) - Math.min(...ys);
		};

		for (const kind of ["chevron", "filled", "cross", "circle"] as const)
			expect(across(arrowHead(kind).d)).toBeGreaterThanOrEqual(7);
	});
});
