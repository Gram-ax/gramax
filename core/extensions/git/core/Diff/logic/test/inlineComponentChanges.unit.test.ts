import compareDocuments from "@ext/git/core/Diff/logic/compareDocuments";
import inlineComponentChanges, { componentChanges } from "@ext/git/core/Diff/logic/inlineComponentChanges";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import { AppSettings } from "@ext/settings/levels/app-settings";
import type { JSONContent } from "@tiptap/core";
import { EditorState } from "prosemirror-state";

const schema = getSchema();
const OPTIONS = {
	minSimilarity: AppSettings.contentCompare.minSimilarity.default,
	sensitivity: AppSettings.contentCompare.sensitivity.default,
	minMatchLength: AppSettings.contentCompare.minMatchLength.default,
};

const tag = (name: string, value: string) => [
	// biome-ignore lint/style/useNamingConvention: Markdoc tag protocol field
	{ $$mdtype: "Tag", name, attributes: { text: value }, children: [] },
];
const component = (text: string, tagValue: unknown): JSONContent => ({
	type: "inlineMd_component",
	attrs: { comment: {}, text, tag: tagValue },
});
const kbd = (value: string) => component(`[kbd:${value}]`, tag("Kbd", value));
const cmd = (value: string) => component(`[cmd:${value}]`, tag("Cmd", value));
const text = (value: string): JSONContent => ({ type: "text", text: value });
const doc = (...content: JSONContent[]): JSONContent => ({
	type: "doc",
	content: [
		{ type: "paragraph", content: [text("Первый абзац.")] },
		{ type: "paragraph", content },
	],
});

const marks = (before: JSONContent, after: JSONContent) => {
	const afterDoc = schema.nodeFromJSON(after);
	const changes = compareDocuments(before, after, schema, OPTIONS);
	return componentChanges(changes, afterDoc).map((change) => ({
		...change,
		node: afterDoc.nodeAt(change.from)?.attrs.text,
	}));
};

describe("componentChanges", () => {
	it("marks a component edited alone, with its old source text", () => {
		const result = marks(
			doc(text("Нажми "), kbd("Ctrl+Z"), text(", чтобы отменить.")),
			doc(text("Нажми "), kbd("Ctrl+Y"), text(", чтобы отменить.")),
		);
		expect(result).toEqual([expect.objectContaining({ node: "[kbd:Ctrl+Y]", oldText: "[kbd:Ctrl+Z]" })]);
	});

	it("marks the single component of an edited block", () => {
		const result = marks(
			doc(text("Нажми "), kbd("Ctrl+Z"), text(", чтобы отменить.")),
			doc(text("Нажми "), kbd("Ctrl+Y"), text(", чтобы повторить.")),
		);
		expect(result).toEqual([expect.objectContaining({ node: "[kbd:Ctrl+Y]", oldText: "[kbd:Ctrl+Z]" })]);
	});

	it("leaves an edited block alone when the component is the same", () => {
		const result = marks(
			doc(text("Нажми "), kbd("Ctrl+Z"), text(", чтобы отменить.")),
			doc(text("Нажми "), kbd("Ctrl+Z"), text(", чтобы вернуть.")),
		);
		expect(result).toEqual([]);
	});

	it("gives no pair when components shifted: two atom entries, both would lie", () => {
		const result = marks(doc(kbd("A"), text(" затем "), kbd("B")), doc(kbd("B"), text(" затем "), kbd("C")));
		expect(result).toEqual([]);
	});

	it("gives no pair in an edited block with two components", () => {
		const result = marks(
			doc(text("Нажми "), kbd("Ctrl+Z"), text(", затем "), kbd("Enter")),
			doc(text("Жми "), kbd("Ctrl+Y"), text(", затем "), kbd("Tab")),
		);
		expect(result).toEqual([]);
	});

	it("gives no pair when the edited block gained a component", () => {
		const result = marks(
			doc(text("Нажми "), kbd("Ctrl+Z"), text(".")),
			doc(text("Нажми "), kbd("Ctrl+Y"), text(" затем "), kbd("Enter"), text(".")),
		);
		expect(result).toEqual([]);
	});

	it("counts a change of the tag alone", () => {
		const result = marks(
			doc(text("Нажми "), component("[kbd:Save]", tag("Kbd", "Save")), text(".")),
			doc(text("Нажми "), component("[kbd:Save]", tag("Cmd", "Save")), text(".")),
		);
		expect(result).toHaveLength(1);
	});

	it("marks a key that became a command", () => {
		const result = marks(doc(text("Нажми "), kbd("Save"), text(".")), doc(text("Нажми "), cmd("Save"), text(".")));
		expect(result).toEqual([expect.objectContaining({ node: "[cmd:Save]", oldText: "[kbd:Save]" })]);
	});

	it("takes the old text from the tag when the source text is empty", () => {
		const result = marks(
			doc(text("Нажми "), component("", tag("Kbd", "Ctrl+Z")), text(".")),
			doc(text("Нажми "), kbd("Ctrl+Y"), text(".")),
		);
		expect(result).toEqual([expect.objectContaining({ oldText: "Ctrl+Z" })]);
	});

	it("keeps the frame without a hint when neither text nor tag has a value", () => {
		const result = marks(
			doc(text("Нажми "), component("", []), text(".")),
			doc(text("Нажми "), kbd("Ctrl+Y"), text(".")),
		);
		expect(result).toEqual([expect.objectContaining({ oldText: null })]);
	});
});

describe("inline component decorations", () => {
	const decorate = (before: JSONContent, after: JSONContent) => {
		const afterDoc = schema.nodeFromJSON(after);
		const changes = compareDocuments(before, after, schema, OPTIONS);
		const plugin = inlineComponentChanges(() => changes);
		const state = EditorState.create({ doc: afterDoc, plugins: [plugin] });
		return plugin.props.decorations?.call(plugin, state)?.find() ?? [];
	};

	it("frames the component and puts the old text into the title", () => {
		const [decoration, ...rest] = decorate(
			doc(text("Нажми "), kbd("Ctrl+Z"), text(".")),
			doc(text("Нажми "), kbd("Ctrl+Y"), text(".")),
		);
		expect(rest).toEqual([]);
		const attrs = (decoration as unknown as { type: { attrs: Record<string, string> } }).type.attrs;
		expect(attrs.class).toBe("diff-inline-changed");
		expect(attrs.title).toContain("[kbd:Ctrl+Z]");
	});

	it("omits the title when there is no old text", () => {
		const [decoration] = decorate(
			doc(text("Нажми "), component("", []), text(".")),
			doc(text("Нажми "), kbd("Ctrl+Y"), text(".")),
		);
		const attrs = (decoration as unknown as { type: { attrs: Record<string, string> } }).type.attrs;
		expect(attrs.title).toBeUndefined();
	});
});
