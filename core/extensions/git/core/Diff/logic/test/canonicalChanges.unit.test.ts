import {
	createCanonicalChanges,
	DIFF_CONTAINERS,
	IGNORED_ATTRS,
	IGNORED_MARKS,
	PAIR_BY_NODE,
} from "@ext/git/core/Diff/logic/canonicalChanges";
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
	ignoreAttrs: IGNORED_ATTRS,
	containers: DIFF_CONTAINERS,
	pairBy: PAIR_BY_NODE,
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

	describe("fragment resolved attributes", () => {
		const fragment = (attrs: Record<string, unknown>): JSONContent => ({
			type: "fragment",
			attrs: { id: "frag", title: "Title", content: [{ name: "p", children: ["old"] }], ...attrs },
		});

		it("ignores changes in resolved fragment attrs", () => {
			const prev = doc([DocCreator.p("Heading"), fragment({ title: "Old", content: [{ text: "old" }] })]);
			const next = doc([DocCreator.p("Heading"), fragment({ title: "New", content: [{ text: "new" }] })]);
			expect(compareDocuments(prev, next, schema, OPTIONS)).toEqual([]);
			expect(libraryChanges(prev, next)).toEqual([]);
		});

		it("reports a change when fragment reference id changes", () => {
			const prev = doc([DocCreator.p("Heading"), fragment({ id: "frag-a" })]);
			const next = doc([DocCreator.p("Heading"), fragment({ id: "frag-b" })]);
			expect(compareDocuments(prev, next, schema, OPTIONS)).toHaveLength(1);
			expect(libraryChanges(prev, next)).toHaveLength(1);
		});

		it("keeps original fragment content on deleted fragment nodeA", () => {
			const content = [{ name: "p", children: ["old body"] }];
			const prev = doc([DocCreator.p("Heading"), fragment({ content })]);
			const next = doc([DocCreator.p("Heading")]);
			const changes = compareDocuments(prev, next, schema, OPTIONS);
			expect(changes).toHaveLength(1);
			expect(changes[0].type).toBe("deleted");
			expect(changes[0].nodeA?.attrs.content).toEqual(content);
		});
	});

	describe("tab pairing by name", () => {
		const tab = (idx: number, name: string, text: string): JSONContent => ({
			type: "tab",
			attrs: { idx, name },
			content: [DocCreator.p(text)],
		});
		const tabs = (...items: JSONContent[]): JSONContent => ({
			type: "tabs",
			attrs: { childAttrs: items.map((item) => item.attrs) },
			content: items,
		});

		it("pairs rewritten tabs with the same name instead of emitting duplicate deleted and inserted tabs", () => {
			const shared = tab(2, "Open Source", "Unchanged shared tab content.");
			const prev = doc([
				DocCreator.p("Загрузка"),
				tabs(tab(0, "Облако", "Старый текст."), tab(1, "Энтерпрайз", "Прежнее описание."), shared),
			]);
			const next = doc([
				DocCreator.p("Загрузка"),
				tabs(
					tab(0, "Облако", "Совершенно новый абзац."),
					tab(1, "Энтерпрайз", "Полностью переписано."),
					shared,
				),
			]);
			const changes = compareDocuments(prev, next, schema, OPTIONS);
			expect(changes.some((c) => c.nodeA?.type.name === "tab" || c.nodeB?.type.name === "tab")).toBe(false);
			expect(changes.some((c) => c.type === "deleted" && c.nodeA?.type.name === "paragraph")).toBe(true);
			expect(changes.some((c) => c.type === "inserted" && c.nodeB?.type.name === "paragraph")).toBe(true);
		});
	});
});
