import alignResourceHrefs from "@ext/git/core/Diff/logic/alignResourceHrefs";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import type { Editor, JSONContent } from "@tiptap/core";

const schema = getSchema();

const attrsOf = (spec: { attrs?: Record<string, unknown> } | undefined, values: Record<string, unknown>) => ({
	...Object.fromEntries(Object.keys(spec?.attrs ?? {}).map((key) => [key, null])),
	...values,
});
const link = (text: string, resourcePath: string, href: string): JSONContent => ({
	type: "text",
	text,
	marks: [{ type: "link", attrs: attrsOf(schema.marks.link.spec, { resourcePath, href, hash: "" }) }],
});
const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content: [{ type: "paragraph", content }] });
const editorOn = (json: JSONContent) => ({ state: { doc: schema.nodeFromJSON(json) } }) as unknown as Editor;
const hrefs = (json: JSONContent) => JSON.stringify(json).match(/"href":"[^"]*"/g);

describe("alignResourceHrefs", () => {
	it("takes the current address of a link to the same article", () => {
		const current = editorOn(
			doc(link("Решение", "./reshenie.md", "gitlab.example.com/dr/board/master/-/prd/reshenie")),
		);
		const baseline = doc(link("Решение", "./reshenie.md", "gitlab.example.com/dr/board:commit-55d3/prd/reshenie"));

		expect(hrefs(alignResourceHrefs(baseline, current))).toEqual([
			'"href":"gitlab.example.com/dr/board/master/-/prd/reshenie"',
		]);
	});

	it("keeps the old address when the link pointed elsewhere", () => {
		const current = editorOn(doc(link("Решение", "./new.md", "host/-/prd/new")));
		const baseline = doc(link("Решение", "./old.md", "host:commit-1/prd/old"));

		expect(hrefs(alignResourceHrefs(baseline, current))).toEqual(['"href":"host:commit-1/prd/old"']);
	});
});
