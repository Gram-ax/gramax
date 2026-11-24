import {
	BUBBLE_MENU_REFRESH_META,
	CustomBubbleMenuPlugin,
	CustomBubbleMenuView,
} from "@ext/markdown/elements/customBubbleMenu/edit/logic/customBubbleMenuPlugin";
import { Schema } from "@tiptap/pm/model";
import { EditorState, NodeSelection, PluginKey, TextSelection } from "@tiptap/pm/state";

const setup = () => {
	const editorDom = document.createElement("div");
	const fullscreenEditor = document.createElement("div");
	fullscreenEditor.contentEditable = "true";
	document.body.append(editorDom, fullscreenEditor);

	const element = document.createElement("div");
	const menuButton = document.createElement("button");
	element.append(menuButton);

	const selectedNode = document.createElement("div");
	const paragraph = document.createElement("p");
	editorDom.append(selectedNode, paragraph);

	const view = { dom: editorDom, state: { selection: null }, nodeDOM: () => selectedNode };
	const menu = new CustomBubbleMenuView({ editor: { view }, element, view } as never);
	document.body.append(element);
	menu.show();

	return { menu, view, editorDom, selectedNode, paragraph, fullscreenEditor, menuButton };
};

const pressEscape = (target: HTMLElement) => {
	const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
	let reachedTarget = false;
	target.addEventListener("keydown", () => {
		reachedTarget = true;
	});
	target.dispatchEvent(event);
	return { prevented: event.defaultPrevented, reachedTarget };
};

describe("The bubble menu takes Escape only from the editor and from itself", () => {
	let ctx: ReturnType<typeof setup>;

	beforeEach(() => {
		ctx = setup();
	});

	afterEach(() => {
		ctx.menu.destroy();
		document.body.innerHTML = "";
	});

	test("Escape typed in a fullscreen editor over the article reaches that editor", () => {
		expect(pressEscape(ctx.fullscreenEditor)).toEqual({ prevented: false, reachedTarget: true });
	});

	test("Escape pressed with nothing focused still dismisses the menu", () => {
		expect(pressEscape(document.body)).toEqual({ prevented: true, reachedTarget: false });
	});

	test("Escape typed in the article still dismisses the menu", () => {
		expect(pressEscape(ctx.editorDom)).toEqual({ prevented: true, reachedTarget: false });
	});

	test("Escape on a button of the menu still dismisses it", () => {
		expect(pressEscape(ctx.menuButton)).toEqual({ prevented: true, reachedTarget: false });
	});
});

describe("A click on the editor brings back the menu dismissed by Escape", () => {
	let ctx: ReturnType<typeof setup>;

	beforeEach(() => {
		ctx = setup();
	});

	afterEach(() => {
		ctx.menu.destroy();
		document.body.innerHTML = "";
	});

	const selection = { from: 0, eq: (other: unknown) => other === selection };

	test("a click on the selected node shows the dismissed menu again", () => {
		ctx.view.state.selection = selection;
		pressEscape(ctx.editorDom);
		const update = jest.spyOn(ctx.menu, "updateHandler").mockImplementation(() => undefined);

		ctx.selectedNode.click();

		expect(update).toHaveBeenCalledWith(ctx.view, true, false);
	});

	test("a click on text that ProseMirror has not turned into a selection yet keeps the menu dismissed", () => {
		ctx.view.state.selection = selection;
		pressEscape(ctx.editorDom);
		const update = jest.spyOn(ctx.menu, "updateHandler").mockImplementation(() => undefined);

		ctx.paragraph.click();

		expect(update).not.toHaveBeenCalled();
	});

	test("a click with no dismissed menu leaves the update to ProseMirror", () => {
		ctx.view.state.selection = selection;
		const update = jest.spyOn(ctx.menu, "updateHandler").mockImplementation(() => undefined);

		ctx.selectedNode.click();

		expect(update).not.toHaveBeenCalled();
	});
});

describe("A click on the selected node shows a menu that has not appeared yet", () => {
	let ctx: ReturnType<typeof setup>;

	const schema = new Schema({
		nodes: {
			doc: { content: "block+" },
			text: { group: "inline" },
			atomBlock: { group: "block", atom: true, selectable: true },
		},
	});
	const nodeSelection = NodeSelection.create(schema.node("doc", null, [schema.node("atomBlock")]), 0);

	beforeEach(() => {
		ctx = setup();
	});

	afterEach(() => {
		ctx.menu.destroy();
		document.body.innerHTML = "";
	});

	// A node view registers its toolbar actions after the selection reaches it; the update that ran in between had nothing to show.
	test("a click on the selected node shows the menu that found nothing to show on selection", () => {
		ctx.view.state.selection = nodeSelection as never;
		ctx.menu.hide();
		const update = jest.spyOn(ctx.menu, "updateHandler").mockImplementation(() => undefined);

		ctx.selectedNode.click();

		expect(update).toHaveBeenCalledWith(ctx.view, true, false);
	});

	test("a click on the selected node leaves a visible menu alone", () => {
		ctx.view.state.selection = nodeSelection as never;
		const update = jest.spyOn(ctx.menu, "updateHandler").mockImplementation(() => undefined);

		ctx.selectedNode.click();

		expect(update).not.toHaveBeenCalled();
	});

	test("a click outside the selected node does not show the menu", () => {
		ctx.view.state.selection = nodeSelection as never;
		ctx.menu.hide();
		const update = jest.spyOn(ctx.menu, "updateHandler").mockImplementation(() => undefined);

		ctx.paragraph.click();

		expect(update).not.toHaveBeenCalled();
	});

	test("a click while the selection is not a node leaves the update to ProseMirror", () => {
		ctx.view.state.selection = { from: 0, eq: () => false } as never;
		ctx.menu.hide();
		const update = jest.spyOn(ctx.menu, "updateHandler").mockImplementation(() => undefined);

		ctx.selectedNode.click();

		expect(update).not.toHaveBeenCalled();
	});
});

// Opening or closing a comment changes only extension storage, yet the toolbar over the same text must yield to it or come back.
describe("A transaction asking for a refresh re-checks the menu", () => {
	const schema = new Schema({
		nodes: { doc: { content: "paragraph+" }, paragraph: { content: "text*" }, text: {} },
	});

	const setupWithPlugin = () => {
		const pluginKey = new PluginKey<number>("refresh-test-menu");
		const element = document.createElement("div");
		const view = { dom: document.createElement("div"), editable: true, state: null as EditorState };
		const plugin = CustomBubbleMenuPlugin({ editor: { view } as never, element, pluginKey });
		const menu = new CustomBubbleMenuView({ editor: { view }, element, view, pluginKey } as never);
		const state = EditorState.create({ schema, plugins: [plugin] });
		const update = jest.spyOn(menu, "updateHandler").mockImplementation(() => undefined);
		return { menu, view, state, update };
	};

	test("a refresh with the selection and the document unchanged re-checks the menu", () => {
		const { menu, view, state, update } = setupWithPlugin();
		view.state = state.apply(state.tr.setMeta(BUBBLE_MENU_REFRESH_META, true));

		menu.update(view as never, state);

		expect(update).toHaveBeenCalledWith(view, true, false, state);
		menu.destroy();
	});

	test("a plain transaction with nothing changed reports no change", () => {
		const { menu, view, state, update } = setupWithPlugin();
		view.state = state.apply(state.tr);

		menu.update(view as never, state);

		expect(update).toHaveBeenCalledWith(view, false, false, state);
		menu.destroy();
	});
});

describe("The bubble menu follows the selection", () => {
	const schema = new Schema({
		nodes: {
			doc: { content: "block+" },
			text: { group: "inline" },
			paragraph: { group: "block", content: "text*" },
			atomBlock: { group: "block", atom: true, selectable: true },
		},
	});
	const doc = schema.node("doc", null, [
		schema.node("atomBlock"),
		schema.node("atomBlock"),
		schema.node("paragraph", null, [schema.text("some text")]),
	]);
	const stateWith = (selection: unknown) => ({ doc, selection }) as never;

	let ctx: ReturnType<typeof setup>;

	beforeEach(() => {
		jest.useFakeTimers();
		ctx = setup();
		(ctx.view as { editable?: boolean }).editable = true;
	});

	afterEach(() => {
		ctx.menu.destroy();
		document.body.innerHTML = "";
		jest.useRealTimers();
	});

	test("moves to another selected element at once", () => {
		const update = jest.spyOn(ctx.menu, "updateHandler").mockImplementation(() => undefined);
		const previous = stateWith(NodeSelection.create(doc, 0));
		ctx.view.state = stateWith(NodeSelection.create(doc, 1));

		ctx.menu.update(ctx.view as never, previous);

		expect(update).toHaveBeenCalledWith(ctx.view, true, false, previous);
	});

	test("waits for the pointer to stop extending a text selection", () => {
		const update = jest.spyOn(ctx.menu, "updateHandler").mockImplementation(() => undefined);
		const previous = stateWith(TextSelection.create(doc, 4, 6));
		ctx.view.state = stateWith(TextSelection.create(doc, 4, 9));

		ctx.menu.update(ctx.view as never, previous);
		expect(update).not.toHaveBeenCalled();

		jest.runAllTimers();
		expect(update).toHaveBeenCalledTimes(1);
	});
});

describe("A hidden menu over a selected node is re-evaluated when its refresh source changes", () => {
	const schema = new Schema({
		nodes: {
			doc: { content: "block+" },
			text: { group: "inline" },
			paragraph: { group: "block", content: "text*" },
			atomBlock: { group: "block", atom: true, selectable: true },
		},
	});
	const doc = schema.node("doc", null, [
		schema.node("atomBlock"),
		schema.node("paragraph", null, [schema.text("text")]),
	]);

	const setupWithRefresh = (selection: unknown) => {
		let refresh: () => void = () => undefined;
		const unsubscribe = jest.fn();
		const view = { dom: document.createElement("div"), state: { selection }, nodeDOM: () => null };
		const menu = new CustomBubbleMenuView({
			editor: { view },
			element: document.createElement("div"),
			view,
			refreshOn: (listener: () => void) => {
				refresh = listener;
				return unsubscribe;
			},
		} as never);
		const update = jest.spyOn(menu, "updateHandler").mockImplementation(() => undefined);
		return { menu, view, update, unsubscribe, refresh: () => refresh() };
	};

	afterEach(() => {
		document.body.innerHTML = "";
	});

	// A node view registers its toolbar actions after the selection reaches it.
	test("shows the menu once the selected node registers its actions", () => {
		const ctx = setupWithRefresh(NodeSelection.create(doc, 0));

		ctx.refresh();

		expect(ctx.update).toHaveBeenCalledWith(ctx.view, true, false);
		ctx.menu.destroy();
	});

	test("leaves a visible menu alone", () => {
		const ctx = setupWithRefresh(NodeSelection.create(doc, 0));
		ctx.menu.show();

		ctx.refresh();

		expect(ctx.update).not.toHaveBeenCalled();
		ctx.menu.destroy();
	});

	test("ignores a text selection", () => {
		const ctx = setupWithRefresh(TextSelection.create(doc, 3, 5));

		ctx.refresh();

		expect(ctx.update).not.toHaveBeenCalled();
		ctx.menu.destroy();
	});

	test("stops listening once destroyed", () => {
		const ctx = setupWithRefresh(NodeSelection.create(doc, 0));

		ctx.menu.destroy();

		expect(ctx.unsubscribe).toHaveBeenCalled();
	});
});
