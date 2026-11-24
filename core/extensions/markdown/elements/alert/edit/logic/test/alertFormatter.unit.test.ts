import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import XmlFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/XmlFormatter";
import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import type { JSONContent } from "@tiptap/core";

const LEGACY = "[alert:info:Важно]\n\nТекст предупреждения.\n\n[/alert]";
const TEXT = "Текст предупреждения.";

const alertOf = (tree: JSONContent): JSONContent | undefined => {
	if (tree?.type === "alert") return tree;
	for (const child of tree?.content ?? []) {
		const found = alertOf(child);
		if (found) return found;
	}
	return undefined;
};

const bodyOf = (alert: JSONContent | undefined) => alert?.content?.[0]?.content?.[0]?.text;

describe("alert formatter", () => {
	it("keeps the alert through the legacy markup and back", async () => {
		const parser = new MarkdownParser();
		const first = await parser.parse(LEGACY);
		const markup = await new MarkdownFormatter().render(first.editTree);
		const second = await parser.parse(markup);

		expect(alertOf(first.editTree)?.attrs).toEqual({ type: "info", title: "Важно" });
		expect(markup).toContain("[alert:info:Важно]");
		expect(alertOf(second.editTree)?.attrs).toEqual({ type: "info", title: "Важно" });
		expect(bodyOf(alertOf(second.editTree))).toBe(TEXT);
	});

	it.each([
		["[alert:info:Важно]", { type: "info", title: "Важно" }],
		["[alert::Важно]", { type: "", title: "Важно" }],
		["[alert:info]", { type: "info", title: null }],
		["[alert]", { type: null, title: null }],
	])("keeps %s through the legacy round trip", async (head, attrs) => {
		const parser = new MarkdownParser();
		const first = await parser.parse(`${head}\n\n${TEXT}\n\n[/alert]`);
		const markup = await new MarkdownFormatter().render(first.editTree);
		const second = await parser.parse(markup);

		expect(alertOf(first.editTree)?.attrs).toEqual(attrs);
		expect(alertOf(second.editTree)?.attrs).toEqual(attrs);
		expect(bodyOf(alertOf(second.editTree))).toBe(TEXT);
	});

	it.each(["a: b", "x]y", "back\\slash"])("keeps the title %s that the legacy tag cannot hold", async (title) => {
		const parser = new MarkdownParser();
		const first = await parser.parse(LEGACY);
		const alert = alertOf(first.editTree);
		if (alert) alert.attrs = { type: "info", title };
		const markup = await new MarkdownFormatter().render(first.editTree);
		const second = await parser.parse(markup);

		expect(markup).not.toContain("[alert");
		expect(alertOf(second.editTree)?.attrs).toEqual({ type: "info", title });
		expect(bodyOf(alertOf(second.editTree))).toBe(TEXT);
	});

	it("writes the xml form and reads it back", async () => {
		const written: string[] = [];
		const state = {
			write: (text: string) => written.push(text),
			renderContent: async () => written.push(TEXT),
			closeBlock: () => undefined,
		};
		const node = { attrs: { type: "info", title: "Важно" } };

		await XmlFormatter.nodeFormatters.alert(state as never, node as never, undefined as never, 0);
		const markup = written.join("");

		expect(markup).toContain('<alert type="info" title="Важно">');
		expect(markup).toContain("</alert>");

		const parsed = alertOf((await new MarkdownParser().parse(markup)).editTree);
		expect(parsed?.attrs).toEqual({ type: "info", title: "Важно" });
		expect(bodyOf(parsed)).toBe(TEXT);
	});
});
