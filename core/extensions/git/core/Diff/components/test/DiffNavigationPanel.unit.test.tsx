import DiffNavigationPanel from "@ext/git/core/Diff/components/DiffNavigationPanel";
import { act, render } from "@testing-library/react";
import type { Editor } from "@tiptap/react";
import { Schema } from "prosemirror-model";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { Profiler } from "react";

const schema = new Schema({
	nodes: {
		doc: { content: "paragraph+" },
		paragraph: { content: "text*", toDOM: () => ["p", 0] },
		text: {},
	},
});

const plainEditor = () => {
	const listeners = new Set<() => void>();
	const place = document.createElement("div");
	document.body.appendChild(place);
	const view: EditorView = new EditorView(place, {
		state: EditorState.create({
			schema,
			doc: schema.node("doc", null, [schema.node("paragraph", null, [schema.text("Текст")])]),
		}),
		dispatchTransaction: (tr) => {
			view.updateState(view.state.apply(tr));
			listeners.forEach((listener) => listener());
		},
	});
	const editor = {
		isDestroyed: false,
		view,
		get state() {
			return view.state;
		},
		on: (_: string, listener: () => void) => listeners.add(listener),
		off: (_: string, listener: () => void) => listeners.delete(listener),
	};
	return editor as unknown as Editor;
};

describe("DiffNavigationPanel outside diff mode", () => {
	it("does not re-render on transactions", () => {
		const editor = plainEditor();
		let commits = 0;
		render(
			<Profiler id="panel" onRender={() => commits++}>
				<DiffNavigationPanel editor={editor} />
			</Profiler>,
		);
		const settled = commits;

		act(() => {
			for (let i = 0; i < 5; i++) editor.view.dispatch(editor.state.tr.insertText("x", 1));
		});

		expect(commits).toBe(settled);
	});
});
