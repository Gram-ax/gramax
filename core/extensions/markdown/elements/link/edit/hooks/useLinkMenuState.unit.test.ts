import { act, renderHook } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { Schema } from "@tiptap/pm/model";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { schema as basicSchema } from "prosemirror-schema-basic";
import { useLinkMenuState } from "./useLinkMenuState";

const schema = new Schema({
	nodes: basicSchema.spec.nodes,
	marks: basicSchema.spec.marks.update("link", {
		attrs: { href: { default: "" }, resourcePath: { default: "" }, hash: { default: "" } },
	}),
});

test.each([
	["short nested group", "./query.md", "/idev%2Fgramax/siem/branch/-/query", "./query.md", ""],
	["short heading", "./query.md", "/idev%2Fgramax/siem/branch/-/query#heading", "./query.md", "#heading"],
	["full editor URL", "./query.md", "/git.example.com/idev%2Fgramax/siem/branch/-/query", "./query.md", ""],
	["short simple group", "./query.md", "/team/siem/branch/-/query", "./query.md", ""],
	["another catalog", "../../other/query.md", "/team/other/branch/-/query", "../../other/query.md", ""],
	[
		"external URL",
		"https://example.com/#heading",
		"https://example.com/#heading",
		"https://example.com/#heading",
		"#heading",
	],
	["local heading", "./query.md", "#heading", "./query.md", "#heading"],
])("preserves the resource path for %s", (_name, relativePath, href, resourcePath, hash) => {
	const mark = schema.marks.link.create({ href: "/old" });
	const doc = schema.node("doc", null, [schema.node("paragraph", null, [schema.text("Link", [mark])])]);
	let state = EditorState.create({ schema, doc, selection: TextSelection.create(doc, 2) });
	const editor = {
		get state() {
			return state;
		},
		view: {
			dispatch: (tr: typeof state.tr) => {
				state = state.apply(tr);
			},
		},
	} as unknown as Editor;
	const { result } = renderHook(() => useLinkMenuState(editor));
	act(() => {
		result.current.updateMarkState();
	});
	act(() => {
		result.current.onUpdate(relativePath, href, mark);
	});
	expect(state.doc.firstChild.firstChild.marks[0].attrs).toEqual({
		href: href.split("#")[0],
		resourcePath,
		hash,
	});
});
