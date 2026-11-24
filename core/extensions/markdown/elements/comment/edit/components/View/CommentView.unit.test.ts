import type { CommentBlock } from "@core-ui/CommentBlock";
import PageDataContext from "@core-ui/ContextServices/PageDataContext";
import CommentView from "@ext/markdown/elements/comment/edit/components/View/CommentView";
import { confirmCommentClose } from "@ext/markdown/elements/comment/edit/logic/confirmCommentClose";
import Comment from "@ext/markdown/elements/comment/edit/model/comment";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import { act, render, waitFor } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { createElement, type ReactElement } from "react";
import type { Instance, Props } from "tippy.js";

interface MockTooltipProps {
	appendTo: () => HTMLElement;
	content: ReactElement<{ children: ReactElement<{ onCreate: (comment: CommentBlock) => void }> }>;
	onMount: (instance: Instance<Props>) => void;
	popperOptions: {
		modifiers: {
			name: string;
			options: { boundary: HTMLElement | string; padding?: Record<string, number> };
		}[];
	};
	visible: boolean;
}

let mockTooltipProps: MockTooltipProps;

jest.mock("@components/Atoms/Tooltip", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest requires this ESM marker.
	__esModule: true,
	default: (props: MockTooltipProps) => {
		mockTooltipProps = props;
		return null;
	},
}));

jest.mock("@ext/markdown/elements/comment/edit/logic/confirmCommentClose", () => ({
	confirmCommentClose: jest.fn(() => Promise.resolve(false)),
}));

const pageData = { user: { info: { mail: "user@example.com", name: "User" } } } as never;

describe("CommentView", () => {
	it("keeps the comment and its shadow inside the article content", () => {
		const articleBoundary = document.createElement("div");
		articleBoundary.className = "article-content-wrapper";
		const editorContainer = document.createElement("div");
		const editorDom = document.createElement("div");
		editorContainer.append(editorDom);
		articleBoundary.append(editorContainer);
		document.body.append(articleBoundary);

		const editor = {
			isEditable: true,
			extensionManager: { extensions: [] },
			view: { dom: editorDom },
			on: jest.fn(),
			off: jest.fn(),
		};

		render(
			createElement(PageDataContext.Provider, {
				value: pageData,
				// biome-ignore lint/correctness/noChildrenProp: createElement requires the provider's children field.
				children: createElement(CommentView, {
					commentId: "",
					editor: editor as never,
					loadComment: jest.fn(),
					saveComment: jest.fn(),
					deleteComment: jest.fn(),
				}),
			}),
		);

		expect(mockTooltipProps.appendTo()).toBe(editorContainer);
		expect(mockTooltipProps.popperOptions.modifiers).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					name: "preventOverflow",
					options: {
						boundary: articleBoundary,
						padding: { bottom: 56, left: 48, right: 48, top: 48 },
					},
				}),
			]),
		);

		articleBoundary.remove();
	});
});

/** the article the comment sits in; no comment marks, so any selection lands outside the comment */
const articleEditor = () => {
	const wrapper = document.createElement("div");
	wrapper.className = "article-content-wrapper";
	const element = document.createElement("div");
	wrapper.append(element);
	document.body.append(wrapper);
	return new Editor({
		element,
		content: {
			type: "doc",
			content: [{ type: "paragraph", content: [{ type: "text", text: "Plain article text" }] }],
		},
		extensions: [Document, Paragraph, Text, Comment],
	});
};

/** the popover as tippy hands it over: `popper` is the DOM the dirty check reads */
const popoverWith = (editorHtml: string): Instance<Props> => {
	const popper = document.createElement("div");
	popper.innerHTML = `<div class="tiptap" contenteditable="true">${editorHtml}</div>`;
	return { popper, state: { isVisible: true } } as unknown as Instance<Props>;
};

const DRAFT = "<p>Draft</p>";
const EMPTY_FIELD = '<p data-placeholder="Leave a comment"></p>';

const renderOpenComment = async (editor: Editor, popover: Instance<Props>) => {
	const saveComment = jest.fn();
	render(
		createElement(PageDataContext.Provider, {
			value: pageData,
			// biome-ignore lint/correctness/noChildrenProp: createElement requires the provider's children field.
			children: createElement(CommentView, {
				commentId: "c1",
				editor,
				loadComment: jest.fn(async () => ({})),
				saveComment,
				deleteComment: jest.fn(),
			}),
		}),
	);
	await waitFor(() => expect(mockTooltipProps.visible).toBe(true));
	act(() => mockTooltipProps.onMount(popover));
	return saveComment;
};

const selectOutsideTheComment = (editor: Editor) =>
	act(() => {
		editor.commands.setTextSelection(3);
	});

describe("Closing the comment popover", () => {
	let editor: Editor;

	beforeEach(() => {
		jest.mocked(confirmCommentClose).mockClear();
		editor = articleEditor();
	});

	afterEach(() => {
		editor.destroy();
	});

	test("an unsent draft asks before the popover closes", async () => {
		await renderOpenComment(editor, popoverWith(DRAFT));

		selectOutsideTheComment(editor);

		expect(confirmCommentClose).toHaveBeenCalledTimes(1);
		expect(mockTooltipProps.visible).toBe(true);
	});

	test("an empty reply field closes without asking", async () => {
		await renderOpenComment(editor, popoverWith(EMPTY_FIELD));

		selectOutsideTheComment(editor);

		expect(confirmCommentClose).not.toHaveBeenCalled();
		expect(mockTooltipProps.visible).toBe(false);
	});

	test("a comment just sent closes without asking while its popover is still fading out", async () => {
		const saveComment = await renderOpenComment(editor, popoverWith(DRAFT));
		act(() => mockTooltipProps.content.props.children.props.onCreate({ comment: { dateTime: "", content: [] } }));
		expect(saveComment).toHaveBeenCalledTimes(1);

		selectOutsideTheComment(editor);

		expect(confirmCommentClose).not.toHaveBeenCalled();
		expect(mockTooltipProps.visible).toBe(false);
	});
});
