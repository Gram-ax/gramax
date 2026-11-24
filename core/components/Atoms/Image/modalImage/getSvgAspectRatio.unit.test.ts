import getSvgAspectRatio from "@components/Atoms/Image/modalImage/getSvgAspectRatio";

// Ровно то, что отдаёт `getBpmnDiagram`.
const BPMN_EXPORT =
	'<?xml version="1.0" encoding="utf-8"?>\n' +
	"<!-- created with bpmn-js / http://bpmn.io -->\n" +
	'<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n' +
	'<svg xmlns="http://www.w3.org/2000/svg" width="340" height="120" viewBox="80 80 340 120" version="1.1"></svg>';

describe("A preview box takes the shape of the drawing", () => {
	test("a plain svg gives the ratio of its viewBox", () => {
		expect(getSvgAspectRatio('<svg viewBox="0 0 800 200"></svg>')).toBe("800 / 200");
	});

	test("an export that starts with an xml prolog gives it too", () => {
		expect(getSvgAspectRatio(BPMN_EXPORT)).toBe("340 / 120");
	});

	test("a drawing without a viewBox keeps the box as it is", () => {
		expect(getSvgAspectRatio('<svg width="100" height="50"></svg>')).toBeUndefined();
		expect(getSvgAspectRatio("")).toBeUndefined();
		expect(getSvgAspectRatio(undefined)).toBeUndefined();
	});

	test("a degenerate viewBox is ignored rather than collapsing the box", () => {
		expect(getSvgAspectRatio('<svg viewBox="0 0 0 200"></svg>')).toBeUndefined();
	});
});
