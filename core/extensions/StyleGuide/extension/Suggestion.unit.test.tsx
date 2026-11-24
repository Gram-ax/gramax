import EditorDestroyGuard from "@ext/markdown/core/edit/components/EditorDestroyGuard";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import { Suggestion } from "@ext/StyleGuide/extension/Suggestion";
import { act, render } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { Plugin, PluginKey } from "prosemirror-state";
import type { Root } from "react-dom/client";

const mockRoots: { root: Root; container: Element }[] = [];

jest.mock("react-dom/client", () => {
	const actual = jest.requireActual("react-dom/client");
	return {
		...actual,
		createRoot: (container: Element) => {
			const root = actual.createRoot(container);
			jest.spyOn(root, "unmount");
			mockRoots.push({ root, container });
			return root;
		},
	};
});

const CONTENT =
	'<p>Text with <suggestion name="Typo" text="right" description="Use the right word" originaltext="wrong">wrong</suggestion> word</p>';

const renderEditor = () => {
	const element = document.createElement("div");
	document.body.appendChild(element);
	const editor = new Editor({ element, extensions: [Document, Paragraph, Text, Suggestion], content: CONTENT });
	const guard = render(<EditorDestroyGuard editor={editor} />);
	const tooltipRoots = () =>
		mockRoots.filter(({ container }) => container !== guard.container).map(({ root }) => root);
	return { editor, unmount: guard.unmount, tooltipRoots };
};

const tooltipsOf = (editor: Editor) =>
	Array.from(editor.view.dom.parentElement.children).filter((child) => child !== editor.view.dom);

const clickSuggestion = (editor: Editor) =>
	act(async () => {
		editor.view.dom.querySelector("suggestion").dispatchEvent(new MouseEvent("click", { bubbles: true }));
	});

const registerOtherPlugin = (editor: Editor) =>
	act(async () => {
		editor.registerPlugin(new Plugin({ key: new PluginKey("other") }));
	});

describe("Style Guide suggestion tooltip", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockRoots.length = 0;
	});

	afterEach(() => {
		document.body.innerHTML = "";
	});

	test("shows the tooltip after the plugins are reconfigured", async () => {
		const { editor, tooltipRoots } = renderEditor();

		await registerOtherPlugin(editor);
		await clickSuggestion(editor);

		expect(tooltipsOf(editor).map((tooltip) => tooltip.textContent)).toEqual([
			expect.stringContaining("Use the right word"),
		]);
		expect(tooltipRoots().map((root) => jest.mocked(root.unmount).mock.calls.length)).toEqual([1, 0]);
		expect(console.error).not.toHaveBeenCalled();
	});

	test("unmounting the editor unmounts every tooltip root and removes the tooltip", async () => {
		const { editor, unmount, tooltipRoots } = renderEditor();
		await registerOtherPlugin(editor);
		await clickSuggestion(editor);
		const tooltips = tooltipsOf(editor);

		await act(async () => {
			unmount();
		});

		expect(editor.isDestroyed).toBe(true);
		expect(tooltips.some((tooltip) => tooltip.isConnected)).toBe(false);
		expect(tooltipRoots()).toHaveLength(2);
		for (const root of tooltipRoots()) expect(root.unmount).toHaveBeenCalledTimes(1);
		expect(console.error).not.toHaveBeenCalled();
	});
});
