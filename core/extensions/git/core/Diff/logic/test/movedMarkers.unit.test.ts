import compareDocuments from "@ext/git/core/Diff/logic/compareDocuments";
import movedMarkers from "@ext/git/core/Diff/logic/movedMarkers";
import DocCreator from "@ext/git/core/Diff/logic/test/utils/DocCreator";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import { AppSettings } from "@ext/settings/levels/app-settings";
import type { JSONContent } from "@tiptap/core";
import { Node } from "prosemirror-model";

const schema = getSchema();
const OPTIONS = {
	minSimilarity: AppSettings.contentCompare.minSimilarity.default,
	sensitivity: AppSettings.contentCompare.sensitivity.default,
	minMatchLength: AppSettings.contentCompare.minMatchLength.default,
};

const doc = (content: JSONContent[]) => Node.fromJSON(schema, { type: "doc", content });
const markers = (beforeContent: JSONContent[], afterContent: JSONContent[]) => {
	const before = doc(beforeContent);
	const after = doc(afterContent);
	return movedMarkers(compareDocuments(before, after, schema, OPTIONS), before, after);
};

describe("movedMarkers", () => {
	it("gives a moved block two markers with a shared pair id", () => {
		const before = [DocCreator.p("Альфа"), DocCreator.p("Бета"), DocCreator.p("Гамма")];
		const after = [DocCreator.p("Бета"), DocCreator.p("Гамма"), DocCreator.p("Альфа")];

		const result = markers(before, after);

		expect(result).toHaveLength(2);
		expect(result[0].pairId).toBe(result[1].pairId);
		expect(result.map((marker) => marker.side).sort()).toEqual(["from", "to"]);
	});

	it("keeps both marker positions inside the current document", () => {
		const before = [DocCreator.p("Альфа"), DocCreator.p("Бета"), DocCreator.p("Гамма")];
		const after = [DocCreator.p("Бета"), DocCreator.p("Гамма"), DocCreator.p("Альфа")];
		const size = doc(after).content.size;

		markers(before, after).forEach((marker) => {
			expect(marker.pos).toBeGreaterThanOrEqual(0);
			expect(marker.pos).toBeLessThanOrEqual(size);
		});
	});

	it("carries the first words of the block for the hint", () => {
		const before = [DocCreator.p("Согласование занимает два рабочих дня"), DocCreator.p("Второй")];
		const after = [DocCreator.p("Второй"), DocCreator.p("Согласование занимает два рабочих дня")];

		expect(markers(before, after)[0].preview).toContain("Согласование занимает");
	});

	it("reports nothing when nothing moved", () => {
		const same = [DocCreator.p("Альфа"), DocCreator.p("Бета")];

		expect(markers(same, same)).toEqual([]);
	});

	it("does not invent a marker pair for a plain edit", () => {
		expect(markers([DocCreator.p("Согласование два дня")], [DocCreator.p("Согласование три дня")])).toEqual([]);
	});
});
