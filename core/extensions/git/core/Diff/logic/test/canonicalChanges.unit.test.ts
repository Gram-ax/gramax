import { createCanonicalChanges, IGNORED_MARKS } from "@ext/git/core/Diff/logic/canonicalChanges";
import compareDocuments from "@ext/git/core/Diff/logic/compareDocuments";
import normalizeForDiff from "@ext/git/core/Diff/logic/normalizeForDiff";
import DocCreator from "@ext/git/core/Diff/logic/test/utils/DocCreator";
import loadDiffFixtures from "@ext/git/core/Diff/logic/test/utils/loadDiffFixtures";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import { AppSettings } from "@ext/settings/levels/app-settings";
import { type DiffChange, DiffExtension } from "@gaurussel/tiptap-diff-utility";
import type { JSONContent } from "@tiptap/core";
import { Node } from "prosemirror-model";
import { EditorState, type Plugin } from "prosemirror-state";

const schema = getSchema();
const OPTIONS = {
	minSimilarity: AppSettings.contentCompare.minSimilarity.default,
	sensitivity: AppSettings.contentCompare.sensitivity.default,
	minMatchLength: AppSettings.contentCompare.minMatchLength.default,
	ignoreMarks: IGNORED_MARKS,
	normalize: normalizeForDiff,
};
const doc = (content: JSONContent[]) => Node.fromJSON(schema, { type: "doc", content });

const libraryChanges = (before: Node, after: Node): DiffChange[] => {
	const editor = { storage: { diff: { changes: [] as DiffChange[] } } };
	const [plugin] = DiffExtension.config.addProseMirrorPlugins.call({
		options: { ...DiffExtension.options, ...OPTIONS, debounceMs: 0, baseline: before.toJSON() },
		editor,
	}) as Plugin[];
	EditorState.create({ schema, doc: after, plugins: [plugin] });
	return editor.storage.diff.changes;
};

const shape = (changes: DiffChange[]) =>
	changes
		.map(({ type, from, to, posA, posB, nodeA, nodeB }) => ({
			type,
			from,
			to,
			posA,
			posB,
			nodeA: nodeA?.toJSON(),
			nodeB: nodeB?.toJSON(),
		}))
		.sort((left, right) => left.from - right.from || left.type.localeCompare(right.type));

describe("canonical change set", () => {
	const before = doc([DocCreator.p("Заголовок"), DocCreator.p("Первый."), DocCreator.p("Второй.")]);
	const after = doc([DocCreator.p("Заголовок"), DocCreator.p("Первый.")]);

	it("computes once per documents and options, recomputes on any of them", () => {
		const compare = jest.fn(compareDocuments);
		const canonical = createCanonicalChanges(compare);

		const first = canonical.resolve(before, after, schema, OPTIONS);
		const again = canonical.resolve(before, after, schema, OPTIONS);
		expect(again).toBe(first);
		expect(compare).toHaveBeenCalledTimes(1);

		canonical.resolve(before, after, schema, { ...OPTIONS, minSimilarity: 0.9 });
		expect(compare).toHaveBeenCalledTimes(2);

		const edited = doc([DocCreator.p("Заголовок"), DocCreator.p("Первый!")]);
		canonical.resolve(before, edited, schema, OPTIONS);
		expect(compare).toHaveBeenCalledTimes(3);
	});

	it("is empty once the old document is synced to the new one", () => {
		const canonical = createCanonicalChanges();
		expect(canonical.resolve(before, after, schema, OPTIONS).length).toBeGreaterThan(0);
		const synced = Node.fromJSON(schema, after.toJSON());
		expect(canonical.resolve(synced, after, schema, OPTIONS)).toHaveLength(0);
	});

	it("adopts the library result without diffing again", () => {
		const compare = jest.fn(compareDocuments);
		const canonical = createCanonicalChanges(compare);

		const adopted = canonical.adopt(before, after, OPTIONS, libraryChanges(before, after));
		expect(canonical.resolve(before, after, schema, OPTIONS)).toBe(adopted);
		expect(compare).not.toHaveBeenCalled();
	});

	describe("adopted library result equals the full comparison", () => {
		for (const fixture of loadDiffFixtures()) {
			it(fixture.name, () => {
				const fixtureBefore = schema.nodeFromJSON(fixture.before);
				const fixtureAfter = schema.nodeFromJSON(fixture.after);
				const adopted = createCanonicalChanges().adopt(
					fixtureBefore,
					fixtureAfter,
					OPTIONS,
					libraryChanges(fixtureBefore, fixtureAfter),
				);

				expect(shape(adopted)).toEqual(shape(compareDocuments(fixtureBefore, fixtureAfter, schema, OPTIONS)));
			});
		}
	});
});
