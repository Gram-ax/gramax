import { DIFF_CONTAINERS } from "@ext/git/core/Diff/logic/canonicalChanges";
import compareDocuments from "@ext/git/core/Diff/logic/compareDocuments";
import normalizeForDiff from "@ext/git/core/Diff/logic/normalizeForDiff";
import DocCreator from "@ext/git/core/Diff/logic/test/utils/DocCreator";
import loadDiffFixtures from "@ext/git/core/Diff/logic/test/utils/loadDiffFixtures";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import { AppSettings } from "@ext/settings/levels/app-settings";
import type { JSONContent } from "@tiptap/core";

const schema = getSchema();

// Must be the app defaults: results depend on them, and copied numbers drift silently.
const OPTIONS = {
	minSimilarity: AppSettings.contentCompare.minSimilarity.default,
	sensitivity: AppSettings.contentCompare.sensitivity.default,
	minMatchLength: AppSettings.contentCompare.minMatchLength.default,
	containers: DIFF_CONTAINERS,
	normalize: normalizeForDiff,
};

const doc = (content: JSONContent[]) => ({ type: "doc", content });

describe("compareDocuments", () => {
	it("needs neither editor nor repository", () => {
		const changes = compareDocuments(
			doc([DocCreator.p("Первый")]),
			doc([DocCreator.p("Первый"), DocCreator.p("Второй")]),
			schema,
			OPTIONS,
		);

		expect(changes.map((c) => c.type)).toEqual(["inserted"]);
	});

	it("accepts both a plain tree and a prosemirror node", () => {
		const before = doc([DocCreator.p("Первый")]);
		const after = doc([DocCreator.p("Второй")]);

		const fromJson = compareDocuments(before, after, schema, OPTIONS);
		const fromNode = compareDocuments(schema.nodeFromJSON(before), schema.nodeFromJSON(after), schema, OPTIONS);

		expect(fromNode.map((c) => c.type)).toEqual(fromJson.map((c) => c.type));
	});

	it("reports nothing for identical documents", () => {
		const same = doc([DocCreator.p("Первый"), DocCreator.p("Второй")]);

		expect(compareDocuments(same, same, schema, OPTIONS)).toEqual([]);
	});

	describe("fixtures", () => {
		const fixtures = loadDiffFixtures();

		it("set is not empty", () => {
			expect(fixtures.length).toBeGreaterThan(0);
		});

		// `known.kind: model` fixtures keep the correct expectation and run as it.failing until the defect is fixed.
		const run = (fixture: (typeof fixtures)[number]) => (fixture.known?.kind === "model" ? it.failing : it);

		for (const fixture of fixtures) {
			run(fixture)(fixture.name, () => {
				const changes = compareDocuments(
					fixture.before as JSONContent,
					fixture.after as JSONContent,
					schema,
					OPTIONS,
				);

				const actual = changes.map((change) => ({
					type: change.type,
					node: (change.nodeB ?? change.nodeA)?.type.name,
					text: (change.nodeB ?? change.nodeA)?.textContent,
				}));

				expect(actual).toEqual(fixture.expected.map(({ attrs: _attrs, ...rest }) => rest));

				fixture.expected.forEach((expected, index) => {
					if (!expected.attrs) return;
					const old = changes[index]?.nodeA?.attrs ?? {};
					expect(old).toEqual(expect.objectContaining(expected.attrs));
				});
			});
		}
	});
});
