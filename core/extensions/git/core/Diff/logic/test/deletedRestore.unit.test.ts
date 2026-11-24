import deletedRestore from "@ext/git/core/Diff/logic/deletedRestore";
import type { DiffChange } from "@gaurussel/tiptap-diff-utility";
import { act } from "@testing-library/react";
import { Schema } from "prosemirror-model";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";

const schema = new Schema({
	nodes: {
		doc: { content: "paragraph+" },
		paragraph: { content: "text*", toDOM: () => ["p", 0] },
		text: {},
	},
});

const mount = (initiallyEditable: boolean) => {
	let editable = initiallyEditable;
	const place = document.createElement("div");
	document.body.appendChild(place);

	let changes: DiffChange[] = [];
	const view = new EditorView(place, {
		state: EditorState.create({
			schema,
			doc: schema.node("doc", null, [schema.node("paragraph", null, [schema.text("Живой текст")])]),
			plugins: [deletedRestore(() => changes)],
		}),
		editable: () => editable,
	});

	const deleted = document.createElement("div");
	deleted.className = "diff-deleted-block node-paragraph";
	deleted.textContent = "Удаленный абзац";
	view.dom.appendChild(deleted);

	const at = view.posAtDOM(deleted, 0);
	const nodeA = schema.node("paragraph", null, [schema.text("Удаленный абзац")]);
	changes = [{ type: "deleted", from: at, to: at, nodeA } as unknown as DiffChange];

	const setEditable = (value: boolean) => {
		editable = value;
		view.setProps({ editable: () => editable });
	};

	view.dispatch(view.state.tr);
	return { view, deleted, setEditable };
};

const restoreHost = (block: HTMLElement) => block.querySelector(":scope > .diff-deleted-restore");

describe("deleted block restore", () => {
	it("offers restore in an editable view", () => {
		const { deleted } = mount(true);
		expect(restoreHost(deleted)).not.toBeNull();
	});

	it("does not offer restore in a read-only view", () => {
		const { deleted } = mount(false);
		expect(restoreHost(deleted)).toBeNull();
	});

	it("unmounts mounted popovers when the view turns read-only", () => {
		jest.useFakeTimers();
		try {
			let mounted: ReturnType<typeof mount>;
			act(() => {
				mounted = mount(true);
			});
			const { deleted, setEditable } = mounted;
			const host = restoreHost(deleted) as HTMLElement;
			expect(host.childNodes.length).toBeGreaterThan(0);

			act(() => {
				setEditable(false);
				jest.runAllTimers();
			});

			expect(host.childNodes).toHaveLength(0);
		} finally {
			jest.useRealTimers();
		}
	});
});
