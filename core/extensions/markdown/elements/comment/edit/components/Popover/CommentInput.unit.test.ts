import { act, fireEvent, render, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { createElement } from "react";
import { CommentInput } from "./CommentInput";

// Floating chrome around the input: it reaches for catalog APIs that no test wires up, and it
// takes no part in the key handling under test.
jest.mock("@ext/markdown/elements/article/edit/helpers/InlineToolbar", () => ({
	InlineToolbar: () => null,
}));

jest.mock("@ext/markdown/elements/link/edit/components/LinkMenu/InlineLinkMenu", () => ({
	InlineLinkMenu: () => null,
}));

// jsdom's Range has no layout geometry at all; ProseMirror reaches for it on every focus/scroll.
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () =>
	({ x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0, toJSON: () => ({}) }) as DOMRect;

const renderInput = (onConfirm: jest.Mock, maxLength?: number) =>
	render(
		createElement(
			TooltipProvider,
			null,
			createElement(CommentInput, {
				autofocus: "end",
				content: [{ type: "paragraph", content: [{ type: "text", text: "hello comment" }] }],
				editable: true,
				maxLength,
				onConfirm,
			}),
		),
	);

const getEditor = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-testid="comment-editor"]');

describe("Comment input keyboard handling", () => {
	test("Mod+Enter confirms the comment once and leaves the document untouched", async () => {
		const onConfirm = jest.fn();
		const { container } = renderInput(onConfirm);

		await waitFor(() => expect(getEditor(container)).not.toBeNull());
		const editor = getEditor(container);
		editor.focus();
		const documentBefore = editor.innerHTML;

		fireEvent.keyDown(editor, { key: "Enter", code: "Enter", keyCode: 13, metaKey: true });

		expect(onConfirm).toHaveBeenCalledTimes(1);
		expect(editor.innerHTML).toBe(documentBefore);
	});

	test("Enter starts a new paragraph and sends nothing", async () => {
		const onConfirm = jest.fn();
		const { container } = renderInput(onConfirm);

		await waitFor(() => expect(getEditor(container)).not.toBeNull());
		const editor = getEditor(container);
		editor.focus();

		fireEvent.keyDown(editor, { key: "Enter", code: "Enter", keyCode: 13 });

		expect(onConfirm).not.toHaveBeenCalled();
		expect(editor.querySelectorAll("p")).toHaveLength(2);
	});

	test("Escape cancels the message, as the cancel button the footer names it on does", async () => {
		const first = jest.fn();
		const latest = jest.fn();
		const input = (onCancel: jest.Mock) =>
			createElement(
				TooltipProvider,
				null,
				createElement(CommentInput, { editable: true, onCancel, onConfirm: jest.fn() }),
			);
		const { container, rerender } = render(input(first));
		await waitFor(() => expect(getEditor(container)).not.toBeNull());
		rerender(input(latest));
		const editor = getEditor(container);
		editor.focus();

		fireEvent.keyDown(editor, { key: "Escape", code: "Escape", keyCode: 27 });

		expect(first).not.toHaveBeenCalled();
		expect(latest).toHaveBeenCalledTimes(1);
	});

	test("Alt+Enter starts a new paragraph and sends nothing", async () => {
		const onConfirm = jest.fn();
		const { container } = renderInput(onConfirm);

		await waitFor(() => expect(getEditor(container)).not.toBeNull());
		const editor = getEditor(container);
		editor.focus();

		fireEvent.keyDown(editor, { key: "Enter", code: "Enter", keyCode: 13, altKey: true });

		expect(onConfirm).not.toHaveBeenCalled();
		expect(editor.querySelectorAll("p")).toHaveLength(2);
	});
});

describe("Comment input with a limit", () => {
	const counter = (container: HTMLElement) => container.querySelector('[data-testid="comment-character-count"]');

	test("shows no counter for a short text and sends it", async () => {
		const onConfirm = jest.fn();
		const { container } = renderInput(onConfirm, 4000);

		await waitFor(() => expect(getEditor(container)).not.toBeNull());
		expect(counter(container)).toBeNull();
		getEditor(container).focus();
		fireEvent.keyDown(getEditor(container), { key: "Enter", code: "Enter", keyCode: 13, metaKey: true });

		expect(onConfirm).toHaveBeenCalledTimes(1);
	});

	test("keeps a text over the limit as it is and does not send it", async () => {
		const onConfirm = jest.fn();
		const { container } = renderInput(onConfirm, 5);

		await waitFor(() => expect(counter(container)?.textContent).toBe("13 / 5"));
		getEditor(container).focus();
		fireEvent.keyDown(getEditor(container), { key: "Enter", code: "Enter", keyCode: 13, metaKey: true });

		expect(onConfirm).not.toHaveBeenCalled();
		expect(getEditor(container).textContent).toBe("hello comment");
		expect(container.querySelector("button[disabled]")).not.toBeNull();
	});

	test("takes text that goes over the limit instead of dropping it", async () => {
		const { container } = renderInput(jest.fn(), 20);

		await waitFor(() => expect(getEditor(container)).not.toBeNull());
		expect(counter(container)).toBeNull();
		const editor = (getEditor(container) as HTMLElement & { editor: Editor }).editor;
		act(() => {
			editor.commands.insertContentAt(editor.state.doc.content.size - 1, " and more text");
		});

		await waitFor(() => expect(counter(container)?.textContent).toBe("27 / 20"));
		expect(getEditor(container).textContent).toBe("hello comment and more text");
	});

	test("asks for what the field is for", async () => {
		const { container } = render(
			createElement(
				TooltipProvider,
				null,
				createElement(CommentInput, { editable: true, onConfirm: jest.fn(), placeholder: "Reply" }),
			),
		);

		await waitFor(() => expect(getEditor(container)).not.toBeNull());
		expect(getEditor(container).getAttribute("aria-label")).toBe("Reply");
	});

	test("puts the cancel of a new message after the send button", async () => {
		const onCancel = jest.fn();
		const { container } = render(
			createElement(
				TooltipProvider,
				null,
				createElement(CommentInput, { editable: true, onCancel, onConfirm: jest.fn() }),
			),
		);

		await waitFor(() => expect(getEditor(container)).not.toBeNull());
		const buttons = container.querySelectorAll("button");
		const cancel = buttons[buttons.length - 1];
		expect(cancel.getAttribute("aria-label")).toMatch(/cancel|отмена/i);
		fireEvent.click(cancel);
		expect(onCancel).toHaveBeenCalledTimes(1);
	});

	test("shows no counter without a limit", async () => {
		const { container } = renderInput(jest.fn());

		await waitFor(() => expect(getEditor(container)).not.toBeNull());
		expect(counter(container)).toBeNull();
	});
});
