import linkChanges, { linkHint, pairLinks } from "@ext/git/core/Diff/logic/linkChanges";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import type { DiffChange } from "@gaurussel/tiptap-diff-utility";
import type { JSONContent } from "@tiptap/core";
import { EditorState } from "prosemirror-state";

const schema = getSchema();

const attrsOf = (spec: { attrs?: Record<string, unknown> } | undefined, values: Record<string, unknown>) => ({
	...Object.fromEntries(Object.keys(spec?.attrs ?? {}).map((key) => [key, null])),
	...values,
});

const link = (text: string, href: string): JSONContent => ({
	type: "text",
	text,
	marks: [{ type: "link", attrs: attrsOf(schema.marks.link.spec, { href }) }],
});
const p = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const node = (json: JSONContent) => schema.nodeFromJSON(json);

describe("pairLinks", () => {
	it("pairs a link by its text and reports the address change", () => {
		const before = node(p({ type: "text", text: "См. " }, link("документацию", "https://old/page")));
		const after = node(p({ type: "text", text: "См. " }, link("документацию", "https://new/page")));

		const pairs = pairLinks(before, after);
		expect(pairs.changed).toHaveLength(1);
		expect(pairs.changed[0]).toMatchObject({
			old: { href: "https://old/page" },
			run: { href: "https://new/page", text: "документацию" },
		});
		expect(pairs.removed).toEqual([]);
		expect(pairs.added).toEqual([]);
	});

	it("keeps two links apart — each gets its own old address", () => {
		const before = node(
			p(link("первая", "https://a/1"), { type: "text", text: " и " }, link("вторая", "https://b/1")),
		);
		const after = node(
			p(link("первая", "https://a/2"), { type: "text", text: " и " }, link("вторая", "https://b/2")),
		);

		const changed = pairLinks(before, after).changed.map(
			({ run, old }) => `${run.text}: ${old.href} → ${run.href}`,
		);
		expect(changed).toEqual(["первая: https://a/1 → https://a/2", "вторая: https://b/1 → https://b/2"]);
	});

	it("does not invent a pair when the text changed too", () => {
		const before = node(p(link("старый текст", "https://old/page")));
		const after = node(p(link("новый текст", "https://new/page")));

		const pairs = pairLinks(before, after);
		expect(pairs.changed).toEqual([]);
		expect(pairs.removed.map((run) => [run.text, run.href])).toEqual([["старый текст", "https://old/page"]]);
		expect(pairs.added.map((run) => [run.text, run.href])).toEqual([["новый текст", "https://new/page"]]);
	});

	it("uses the first free link with the same text", () => {
		const before = node(p(link("тут", "https://a"), { type: "text", text: " " }, link("тут", "https://b")));
		const after = node(p(link("тут", "https://a"), { type: "text", text: " " }, link("тут", "https://c")));

		const pairs = pairLinks(before, after);
		expect(pairs.changed.map(({ run, old }) => [old.href, run.href])).toEqual([["https://b", "https://c"]]);
	});
});

describe("link decorations", () => {
	it("decorates the changed link at its position in the current document", () => {
		const before = node(p({ type: "text", text: "См. " }, link("документацию", "https://old/page")));
		const afterDoc = schema.nodeFromJSON({
			type: "doc",
			content: [
				p({ type: "text", text: "Вводный абзац." }),
				p({ type: "text", text: "См. " }, link("документацию", "https://new/page")),
			],
		});
		const after = afterDoc.child(1);
		const posB = afterDoc.child(0).nodeSize;
		const changes: DiffChange[] = [
			{ type: "modified", from: posB, to: posB + after.nodeSize, nodeA: before, posA: 0, nodeB: after, posB },
		];
		const plugin = linkChanges(() => changes);
		const state = EditorState.create({ doc: afterDoc, plugins: [plugin] });

		const decorations = plugin.props.decorations?.call(plugin, state);
		const found = decorations?.find() ?? [];
		expect(found).toHaveLength(1);
		const [decoration] = found;
		expect(decoration.from).toBe(posB + 1 + 4);
		expect(decoration.to).toBe(posB + 1 + 4 + "документацию".length);
		expect(decoration.spec).toBeDefined();
		expect(afterDoc.textBetween(decoration.from, decoration.to)).toBe("документацию");
	});

	it("writes both addresses into the hint", () => {
		expect(linkHint("https://old/page", "https://new/page")).toContain("https://old/page");
		expect(linkHint("https://old/page", "https://new/page")).toContain("https://new/page");
	});
});
