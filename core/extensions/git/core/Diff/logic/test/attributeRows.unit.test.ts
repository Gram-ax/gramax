/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import attributeRows from "@ext/git/core/Diff/logic/attributeRows";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import type { JSONContent } from "@tiptap/core";

jest.mock("@ext/localization/locale/translate", () => ({
	__esModule: true,
	default: (key: string) =>
		({
			"diff.attrs.image": "картинка",
			"diff.attrs.heading": "заголовок",
			"diff.attrs.level": "уровень {level}",
			"diff.attrs.link": "ссылка «{text}»",
			"diff.attrs.link-plain": "ссылка",
			"diff.attrs.code-language": "язык кода",
			"diff.attrs.not-set": "не задан",
		})[key] ?? key,
}));

const schema = getSchema();

const attrsOf = (spec: { attrs?: Record<string, unknown> } | undefined, values: Record<string, unknown>) => ({
	...Object.fromEntries(Object.keys(spec?.attrs ?? {}).map((key) => [key, null])),
	...values,
});
const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });
const link = (text: string, href: string, resourcePath?: string): JSONContent => ({
	type: "text",
	text,
	marks: [
		{
			type: "link",
			attrs: attrsOf(schema.marks.link.spec, { href, resourcePath: resourcePath ?? null, hash: "" }),
		},
	],
});
const p = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const image = (src: string): JSONContent => ({ type: "image", attrs: attrsOf(schema.nodes.image.spec, { src }) });
const heading = (level: number): JSONContent => ({
	type: "heading",
	attrs: { level },
	content: [{ type: "text", text: "Раздел" }],
});

describe("attributeRows", () => {
	it("reports a replaced image file and a heading level", () => {
		const rows = attributeRows(
			doc(heading(2), image("pics/old.png")),
			doc(heading(3), image("pics/new.png")),
			schema,
		);
		expect(rows.rows.map((row) => `${row.label}: ${row.from} → ${row.to}`)).toEqual([
			"картинка: old.png → new.png",
			"заголовок: уровень 2 → уровень 3",
		]);
	});

	it("reports a link address change by the link text", () => {
		const rows = attributeRows(
			doc(p(link("документация", "https://old"))),
			doc(p(link("документация", "https://new"))),
			schema,
		);
		expect(rows.rows).toEqual([{ label: "ссылка «документация»", from: "https://old", to: "https://new" }]);
		expect(rows.removedLinks).toEqual([]);
		expect(rows.addedLinks).toEqual([]);
	});

	it("keeps the full long address for the character diff", () => {
		const rows = attributeRows(
			doc(p(link("решение", "gitlab.example.com/dr/gramax-board/master/-/prd/old-name"))),
			doc(p(link("решение", "gitlab.example.com/dr/gramax-board/master/-/prd/new-name"))),
			schema,
		);
		expect(rows.rows).toEqual([
			{
				label: "ссылка «решение»",
				from: "gitlab.example.com/dr/gramax-board/master/-/prd/old-name",
				to: "gitlab.example.com/dr/gramax-board/master/-/prd/new-name",
			},
		]);
	});

	it("reports a changed code block language", () => {
		const code = (language: string | null): JSONContent => ({
			type: "code_block",
			attrs: attrsOf(schema.nodes.code_block.spec, { language }),
			content: [{ type: "text", text: "board/" }],
		});
		const rows = attributeRows(doc(code(null)), doc(code("1C")), schema);
		expect(rows.rows).toEqual([{ label: "язык кода", from: "не задан", to: "1C" }]);
	});

	it("shows article links by their markdown path, not by the revision address", () => {
		const rows = attributeRows(
			doc(p(link("Каталоги", "host/board/master/board:commit-55d3/epic/catalogs", "../epic/catalogs.md"))),
			doc(p(link("Каталоги", "host/board/master/-/done/agent", "../done/agent.md"))),
			schema,
		);
		expect(rows.rows).toEqual([
			{ label: "ссылка «Каталоги»", from: "../epic/catalogs.md", to: "../done/agent.md" },
		]);
	});

	it("does not report a link whose revision address differs but the path is the same", () => {
		const rows = attributeRows(
			doc(p(link("Каталоги", "host/board/master/board:commit-55d3/epic/catalogs", "../epic/catalogs.md"))),
			doc(p(link("Каталоги", "host/board/master/-/epic/catalogs", "../epic/catalogs.md"))),
			schema,
		);
		expect(rows).toEqual({ rows: [], removedLinks: [], addedLinks: [] });
	});

	it("shows an edited bare address as one row", () => {
		const old = "https://gram.ax/resources/docs/doc-portal/logo-and-go-to-site";
		const now = "https://gram.ax/resources/docs/doc-portal/logo-and-to-site";
		const rows = attributeRows(doc(p(link(old, old))), doc(p(link(now, now))), schema);
		expect(rows.rows).toEqual([{ label: "ссылка", from: old, to: now }]);
		expect(rows.removedLinks).toEqual([]);
		expect(rows.addedLinks).toEqual([]);
	});

	it("pairs a link whose text was corrected without a row when the address stayed", () => {
		const rows = attributeRows(
			doc(p(link("документацыя", "https://docs"))),
			doc(p(link("документация", "https://docs"))),
			schema,
		);
		expect(rows).toEqual({ rows: [], removedLinks: [], addedLinks: [] });
	});

	it("lists renamed links separately without inventing pairs", () => {
		const rows = attributeRows(
			doc(p(link("a", "https://a"), { type: "text", text: " " }, link("b", "https://b"))),
			doc(p(link("c", "https://c"), { type: "text", text: " " }, link("d", "https://d"))),
			schema,
		);
		expect(rows.rows).toEqual([]);
		expect(rows.removedLinks).toEqual([
			{ text: "a", href: "https://a" },
			{ text: "b", href: "https://b" },
		]);
		expect(rows.addedLinks).toEqual([
			{ text: "c", href: "https://c" },
			{ text: "d", href: "https://d" },
		]);
	});

	it("does not invent a replacement when one of two images is gone", () => {
		const rows = attributeRows(doc(image("a.png"), image("b.png")), doc(image("b.png")), schema);
		expect(rows.rows).toEqual([]);
	});

	it("is empty when attributes did not change", () => {
		const rows = attributeRows(
			doc(p({ type: "text", text: "то же" })),
			doc(p({ type: "text", text: "то же" })),
			schema,
		);
		expect(rows).toEqual({ rows: [], removedLinks: [], addedLinks: [] });
	});
});
