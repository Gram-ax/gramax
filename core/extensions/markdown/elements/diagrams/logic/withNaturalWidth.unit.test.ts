import withNaturalWidth from "@ext/markdown/elements/diagrams/logic/withNaturalWidth";

describe("Natural width of a rendered diagram", () => {
	test("a Mermaid svg gets the width it was drawn at", () => {
		const svg = '<svg id="m" width="100%" style="max-width: 512.5px;" viewBox="-8 -8 512.5 96"><g/></svg>';

		expect(withNaturalWidth(svg)).toBe(
			'<svg id="m" width="512.5" style="max-width: 512.5px;" viewBox="-8 -8 512.5 96"><g/></svg>',
		);
	});

	test("only the root svg changes", () => {
		const svg = '<svg width="100%" viewBox="0 0 400 50"><svg width="100%" viewBox="0 0 10 10"/></svg>';

		expect(withNaturalWidth(svg)).toBe(
			'<svg width="400" viewBox="0 0 400 50"><svg width="100%" viewBox="0 0 10 10"/></svg>',
		);
	});

	test("an svg with its own width stays as it is", () => {
		const svg = '<svg width="320px" height="80px" viewBox="0 0 320 80"/>';

		expect(withNaturalWidth(svg)).toBe(svg);
	});

	test("an svg without a viewBox stays as it is", () => {
		const svg = '<svg width="100%"><g/></svg>';

		expect(withNaturalWidth(svg)).toBe(svg);
	});
});
