import DiffNavigationPanel from "@ext/git/core/Diff/components/DiffNavigationPanel";
import { act, fireEvent, render } from "@testing-library/react";
import type { Editor } from "@tiptap/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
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

describe("DiffNavigationPanel in revision mode", () => {
	it("shows author info and exit button even without diff stops or an editor", () => {
		const onExit = jest.fn();
		const { getByText, getByLabelText, queryByRole } = render(
			<TooltipProvider>
				<DiffNavigationPanel
					editor={null}
					revision={{
						info: {
							kind: "commit",
							oid: "fee525e1ced9f181e9cd0624d77511e7b81b01cc",
							authorName: "Nikita Voronov",
							timestamp: Date.now() - 60_000,
						},
						exitLabel: "Вернуться к текущей версии",
						onExit,
					}}
				/>
			</TooltipProvider>,
		);

		expect(getByText("Nikita Voronov")).toBeTruthy();
		expect(queryByRole("status")).toBeNull();
		fireEvent.click(getByLabelText("Вернуться к текущей версии"));
		expect(onExit).toHaveBeenCalledTimes(1);
	});

	it("shows short hashes while compare timestamps are not loaded yet", () => {
		const { getByText } = render(
			<TooltipProvider>
				<DiffNavigationPanel
					editor={null}
					revision={{
						info: {
							kind: "compare",
							oldOid: "dbf3b1f1ced9f181e9cd0624d77511e7b81b01cc",
							newOid: "fee525e1ced9f181e9cd0624d77511e7b81b01cc",
						},
						exitLabel: "Вернуться к текущей версии",
						onExit: jest.fn(),
					}}
				/>
			</TooltipProvider>,
		);

		expect(getByText("dbf3b1f")).toBeTruthy();
		expect(getByText("fee525e")).toBeTruthy();
	});
});
