import compareDocuments from "@ext/git/core/Diff/logic/compareDocuments";
import inlineComponentChanges, {
	componentChanges,
	previousText,
} from "@ext/git/core/Diff/logic/inlineComponentChanges";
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

const component = (type: string, value: string): JSONContent => ({
	type,
	attrs: { markupAttrs: { text: value }, text: value },
});
const kbd = (value: string) => component("kbd", value);
const cmd = (value: string) => component("cmd", value);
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
		node: previousText(afterDoc.nodeAt(change.from)),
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

	it("marks a key that became a command", () => {
		const result = marks(doc(text("Нажми "), kbd("Save"), text(".")), doc(text("Нажми "), cmd("Save"), text(".")));
		expect(result).toEqual([expect.objectContaining({ node: "[cmd:Save]", oldText: "[kbd:Save]" })]);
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
});
