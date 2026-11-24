import getDiagramOwnWidth from "@ext/markdown/elements/diagrams/logic/getDiagramOwnWidth";

describe("Own width of a rendered diagram", () => {
	test("a diagram that keeps its text size has its width", () => {
		expect(getDiagramOwnWidth('<svg data-gx-scroll="" width="640" viewBox="0 0 640 300"><g/></svg>')).toBe(640);
	});

	test("a Gramax diagram has its max-width", () => {
		expect(getDiagramOwnWidth('<svg width="86" style="max-width:86px" viewBox="0 0 86 40"><g/></svg>')).toBe(86);
	});

	test("a Mermaid diagram has its max-width", () => {
		expect(getDiagramOwnWidth('<svg width="100%" style="max-width: 512.5px;" viewBox="0 0 512.5 96"/>')).toBe(
			512.5,
		);
	});

	test("a nested svg does not lend its width", () => {
		expect(getDiagramOwnWidth('<svg width="100%"><svg style="max-width:10px"/></svg>')).toBeUndefined();
	});

	test("a picture that takes any width has none", () => {
		expect(getDiagramOwnWidth('<svg width="100%" viewBox="0 0 400 50"/>')).toBeUndefined();
		expect(getDiagramOwnWidth(undefined)).toBeUndefined();
	});
});
