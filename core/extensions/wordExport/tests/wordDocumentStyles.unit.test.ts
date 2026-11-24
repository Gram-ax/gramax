import { OrderedListStarts } from "@ext/wordExport/lists/orderedListStarts";
import { getWordDocumentStyles } from "@ext/wordExport/options/wordDocumentStyles";

const references = (styles: Awaited<ReturnType<typeof getWordDocumentStyles>>) =>
	styles.numbering.config.map((config) => config.reference);

describe("Document numbering with ordered list start numbers", () => {
	test("without starts the cached styles are returned as they are", async () => {
		const styles = await getWordDocumentStyles();
		expect(await getWordDocumentStyles()).toBe(styles);
		expect(references(styles)).toEqual(["orderedList", "bulletList", "taskList", "taskListChecked"]);
	});

	test("every registered start gets its own reference with start on its level only", async () => {
		const styles = await getWordDocumentStyles([
			{ start: 7, level: 0 },
			{ start: 3, level: 1 },
		]);
		expect(references(styles)).toEqual([
			"orderedList",
			"bulletList",
			"taskList",
			"taskListChecked",
			"orderedList-7-0",
			"orderedList-3-1",
		]);
		const startsOf = (reference: string) =>
			styles.numbering.config.find((config) => config.reference === reference).levels.map((level) => level.start);
		expect(startsOf("orderedList-7-0")).toEqual([
			7,
			undefined,
			undefined,
			undefined,
			undefined,
			undefined,
			undefined,
			undefined,
			undefined,
		]);
		expect(startsOf("orderedList-3-1")).toEqual([
			undefined,
			3,
			undefined,
			undefined,
			undefined,
			undefined,
			undefined,
			undefined,
			undefined,
		]);
		expect(startsOf("orderedList")).toEqual(Array(9).fill(undefined));
		expect(references(await getWordDocumentStyles())).toHaveLength(4);
	});

	test("a start of 1 is not registered and repeated pairs collapse", () => {
		const starts = new OrderedListStarts();
		starts.add(1, 0);
		expect(starts.entries()).toEqual([]);
		starts.add(7, 0);
		starts.add(7, 0);
		starts.add(7, 1);
		expect(starts.entries()).toEqual([
			{ start: 7, level: 0 },
			{ start: 7, level: 1 },
		]);
	});
});
