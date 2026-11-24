import {
	NUMBERING_PLACEHOLDER_REGEX,
	orderedListReference,
	parseNumberingReference,
} from "@ext/wordExport/lists/numberingReferences";

describe("Numbering reference of an ordered list with a start number", () => {
	test.each([
		[1, 0, "orderedList"],
		[7, 1, "orderedList-7-1"],
		[0, 2, "orderedList-0-2"],
	])("start %s on level %s is referenced as %s", (start, level, reference) => {
		expect(orderedListReference(start, level)).toBe(reference);
	});

	test("the reference parses back into its base, start and level", () => {
		expect(parseNumberingReference("orderedList-7-1")).toEqual({ base: "orderedList", start: 7, level: 1 });
		expect(parseNumberingReference("orderedList-0-2")).toEqual({ base: "orderedList", start: 0, level: 2 });
		expect(parseNumberingReference("orderedList")).toEqual({ base: "orderedList" });
		expect(parseNumberingReference("bulletList")).toEqual({ base: "bulletList" });
	});

	test.each([
		["{orderedList-7-1-12}", "orderedList-7-1"],
		["{orderedList-3}", "orderedList"],
		["{taskListChecked-0}", "taskListChecked"],
	])("placeholder %s is recognised with reference %s", (placeholder, reference) => {
		expect(placeholder.match(NUMBERING_PLACEHOLDER_REGEX)?.[1]).toBe(reference);
	});

	test.each(["{orderedList-7-12}", "{foo-1}", "{orderedList-7-1}"])(
		"placeholder %s is not a start reference",
		(placeholder) => {
			expect(NUMBERING_PLACEHOLDER_REGEX.test(placeholder)).toBe(false);
		},
	);
});
