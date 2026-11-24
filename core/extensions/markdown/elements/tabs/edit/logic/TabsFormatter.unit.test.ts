import type { FormatterType } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/getFormatterType";
import type { MarkdownSerializerState } from "@ext/markdown/core/edit/logic/Prosemirror/to_markdown";
import TabsFormatter from "@ext/markdown/elements/tabs/edit/logic/TabsFormatter";
import type TabAttrs from "@ext/markdown/elements/tabs/model/TabAttrs";
import { Schema } from "@tiptap/pm/model";

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: { content: "text*", group: "block" },
		text: {},
		tabs: { content: "tab+", group: "block", attrs: { childAttrs: { default: [] } } },
		tab: {
			content: "block+",
			attrs: { name: { default: null }, idx: { default: null }, property: { default: null } },
		},
	},
});

const tab = (name: string, idx: number) =>
	schema.node("tab", { name, idx }, [schema.node("paragraph", null, [schema.text(name)])]);

const tabs = (childAttrs: TabAttrs[], ...children: ReturnType<typeof tab>[]) =>
	schema.node("tabs", { childAttrs }, children);

const formatter = { openTag: () => "", closeTag: () => "", indentsContainers: false } as unknown as FormatterType;

const serialize = (node: ReturnType<typeof tabs>) => {
	const state = {
		wrapContainer: async () => {},
		renderStructuralChildren: async () => {},
	} as unknown as MarkdownSerializerState;
	return TabsFormatter(formatter)(state, node, node, 0);
};

describe("TabsFormatter", () => {
	test("serializes tabs whose childAttrs outnumber their tab children", async () => {
		const node = tabs(
			[
				{ name: "A", idx: 0 },
				{ name: "B", idx: 1 },
				{ name: "C", idx: 2 },
			],
			tab("A", 0),
			tab("B", 1),
		);

		await expect(serialize(node)).resolves.toBeUndefined();
		expect(node.child(0).attrs.name).toBe("A");
		expect(node.child(1).attrs.name).toBe("B");
	});

	test("keeps a tab's own attrs when childAttrs has no entry for it", async () => {
		const node = tabs([{ name: "Renamed", idx: 0 }], tab("A", 0), tab("B", 1));

		await serialize(node);

		expect(node.child(0).attrs.name).toBe("Renamed");
		expect(node.child(1).attrs.name).toBe("B");
	});
});
