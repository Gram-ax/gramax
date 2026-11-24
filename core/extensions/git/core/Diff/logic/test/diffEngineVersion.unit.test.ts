import DocCreator from "@ext/git/core/Diff/logic/test/utils/DocCreator";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import { AppSettings } from "@ext/settings/levels/app-settings";
import { Diff } from "@gaurussel/tiptap-diff-utility";
import type { JSONContent } from "@tiptap/core";

// Use the app defaults, not literals: hardcoded values silently drift from the product.
const OPTIONS = {
	minSimilarity: AppSettings.contentCompare.minSimilarity.default,
	sensitivity: AppSettings.contentCompare.sensitivity.default,
	minMatchLength: AppSettings.contentCompare.minMatchLength.default,
};

const schema = getSchema();
const doc = (content: JSONContent[]) => ({ type: "doc", content });

const compare = (before: JSONContent[], after: JSONContent[]) =>
	new Diff(doc(before), doc(after), schema, schema).diff(OPTIONS);

const typesOf = (before: JSONContent[], after: JSONContent[]) => compare(before, after).map((c) => c.type);
const textsOf = (before: JSONContent[], after: JSONContent[]) =>
	compare(before, after).map((c) => (c.nodeB ?? c.nodeA)?.textContent);

describe("diff engine version", () => {
	describe("repeated headings", () => {
		const release = (version: string) => [DocCreator.h(2, `Релиз ${version}`), DocCreator.h(3, "Что нового")];
		const before = [...release("1.2"), ...release("1.1")];
		const after = [...release("1.2"), ...release("1.3"), ...release("1.1")];

		it("reports insertion only", () => {
			expect(typesOf(before, after)).toEqual(["inserted", "inserted"]);
		});

		it("leaves untouched blocks alone", () => {
			expect(textsOf(before, after)).toEqual(["Релиз 1.3", "Что нового"]);
		});
	});

	it("still detects a real move", () => {
		const before = [DocCreator.p("Alpha"), DocCreator.p("Beta"), DocCreator.p("Gamma")];
		const after = [DocCreator.p("Gamma"), DocCreator.p("Alpha"), DocCreator.p("Beta")];

		expect(typesOf(before, after)).toEqual(["moved"]);
		expect(textsOf(before, after)).toEqual(["Gamma"]);
	});

	describe("behaviour on ordinary documents", () => {
		it("added paragraph", () => {
			expect(typesOf([DocCreator.p("Первый")], [DocCreator.p("Первый"), DocCreator.p("Второй")])).toEqual([
				"inserted",
			]);
		});

		it("deleted paragraph", () => {
			expect(typesOf([DocCreator.p("Первый"), DocCreator.p("Второй")], [DocCreator.p("Первый")])).toEqual([
				"deleted",
			]);
		});

		it("edit inside a paragraph", () => {
			const changes = compare(
				[DocCreator.p("Согласование занимает два дня")],
				[DocCreator.p("Согласование занимает три дня")],
			);

			expect(changes.map((c) => c.type)).toEqual(["modified"]);
			expect(changes[0].inlineChanges?.length).toBeGreaterThan(0);
		});

		it("edit inside a list item", () => {
			const item = (text: string) => DocCreator.listItem(DocCreator.p(text));
			const list = (last: string) => [
				DocCreator.bulletList(item("Первый пункт"), item("Второй пункт"), item(last)),
			];

			const changes = compare(list("Третий пункт"), list("Третий пункт исправлен"));

			expect(changes.map((c) => c.type)).toEqual(["modified"]);
			expect(changes[0].nodeB?.type.name).toBe("listItem");
		});

		it("identical documents produce no changes", () => {
			const same = [DocCreator.p("Первый"), DocCreator.p("Второй")];

			expect(typesOf(same, same)).toEqual([]);
		});
	});

	it("keeps an article conflict replacement inline instead of cloning the stored paragraph", () => {
		const paragraph = (text: string) => DocCreator.p(text);
		const conflict = (mine: string, incoming: string) => ({
			type: "gitConflict",
			attrs: { raw: "conflict", resolution: null },
			content: [
				{
					type: "gitConflictMineSide",
					attrs: { kind: "mine", label: "HEAD", raw: mine, author: null, date: null },
					content: [paragraph(mine)],
				},
				{
					type: "gitConflictIncomingSide",
					attrs: { kind: "incoming", label: "main", raw: incoming, author: null, date: null },
					content: [paragraph(incoming)],
				},
			],
		});
		const incoming = "The release is available on Wednesday.";
		const mine = "The release is available on Monday.";
		const changes = compare([conflict(incoming, incoming)], [conflict(mine, incoming)]);

		expect(changes).toHaveLength(1);
		expect(changes[0]).toMatchObject({ type: "modified", nodeB: { type: { name: "gitConflictMineSide" } } });
		expect(changes[0].inlineChanges).toEqual([
			{
				type: "replace",
				fromA: 30,
				toA: 39,
				fromB: 30,
				toB: 36,
			},
		]);
	});
});
