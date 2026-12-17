import { MinimizedArticleStyled } from "@components/Article/MiniArticle";
import ButtonStateService from "@core-ui/ContextServices/ButtonStateService/ButtonStateService";
import { cn } from "@core-ui/utils/cn";
// biome-ignore lint/style/noRestrictedImports: out of scope
import styled from "@emotion/styled";
import t from "@ext/localization/locale/translate";
import { getSimpleExtensions } from "@ext/markdown/core/edit/logic/getExtensions";
import { subscribeToInlineToolbarChanges } from "@ext/markdown/core/edit/logic/hooks/useShouldShowInlineToolbar";
import type { InlineToolbarButtons } from "@ext/markdown/elements/article/edit/helpers/InlineEditPanel";
import { InlineToolbar } from "@ext/markdown/elements/article/edit/helpers/InlineToolbar";
import { CommentFooter } from "@ext/markdown/elements/comment/edit/components/Popover/CommentFooter";
import { usePendingConfirm } from "@ext/markdown/elements/comment/edit/components/Popover/usePendingConfirm";
import Comment from "@ext/markdown/elements/comment/edit/model/comment";
import { InlineLinkMenu } from "@ext/markdown/elements/link/edit/components/LinkMenu/InlineLinkMenu";
import Link from "@ext/markdown/elements/link/edit/model/link";
import { Placeholder } from "@ext/markdown/elements/placeholder/placeholder";
import { type Editor, type FocusPosition, isNodeEmpty, type JSONContent } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { EditorContent, EditorContext, useEditor } from "@tiptap/react";
import { memo, type RefObject, useCallback, useRef } from "react";

export const countCharacters = (doc: ProseMirrorNode) => doc.textBetween(0, doc.content.size, undefined, " ").length;

export interface CommentInputProps {
	content?: JSONContent[];
	autofocus?: FocusPosition;
	editable?: boolean;
	isNewComment?: boolean;
	maxLength?: number;
	placeholder?: string;
	containerRef?: RefObject<HTMLDivElement>;
	/** A promise keeps the send button spinning until it settles. */
	onConfirm: (content: JSONContent[]) => unknown;
	onCancel?: () => void;
}

const StyledEditorContent = styled(EditorContent)`
	flex: 1 1 auto;
	min-width: 0;
	max-width: 100%;
	word-break: break-word;

	&[data-state="new"] {
		overflow-y: auto;
		max-height: min(25vh, 15rem);
	}

	> div {
		flex-grow: 1;
	}

	&:has(> div > *:nth-last-of-type(2)) {
		width: 100%;
	}

	p:last-of-type {
		margin-bottom: 0 !important;
	}
`;

const inlineToolbarButtons: InlineToolbarButtons = {
	tableGroup: {
		mergeCells: false,
		splitCells: false,
		deleteRow: false,
		deleteColumn: false,
		aggregation: false,
	},
	inlineGroup: {
		file: false,
		comment: false,
		prettify: false,
		discuss: false,
	},
};

export const CommentInput = memo((props: CommentInputProps) => {
	const {
		content = [{ type: "paragraph", content: [] }],
		autofocus = false,
		editable,
		onConfirm,
		onCancel,
		isNewComment = true,
		maxLength,
		placeholder = t("leave-comment"),
		containerRef,
	} = props;
	const { confirm, sending } = usePendingConfirm(onConfirm);
	// The editor keeps the key handler it was created with, so Escape reads the latest cancel.
	const cancel = useRef(onCancel);
	cancel.current = onCancel;

	const onKeyDown = useCallback(
		(view: EditorView, event: KeyboardEvent) => {
			if (event.key === "Escape" && cancel.current) {
				event.preventDefault();
				cancel.current();
				return true;
			}
			if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
				const { doc } = view.state;
				if (isNodeEmpty(doc) || !view.hasFocus() || (maxLength && countCharacters(doc) > maxLength)) return;

				event.preventDefault();
				confirm(doc.toJSON().content);
				return true;
			}
		},
		[confirm, maxLength],
	);

	const editor = useEditor(
		{
			content: { type: "doc", content },
			extensions: [
				...getSimpleExtensions(),
				Comment,
				Document,
				Link,
				Placeholder.configure({
					placeholder: ({ editor, node }) => {
						const isFirstParagraph =
							editor.state.doc.firstChild.type.name === "paragraph" &&
							editor.state.doc.firstChild === node;

						if (isFirstParagraph) return `${placeholder}...`;
					},
				}),
			],
			editorProps: {
				handleKeyDown: onKeyDown,
				attributes: {
					"data-testid": "comment-editor",
					...(editable ? { role: "textbox", "aria-label": placeholder } : {}),
				},
			},
			autofocus: autofocus,
			editable: editable,
		},
		[editable],
	);

	const shouldShow = useCallback(({ editor }: { editor: Editor }) => {
		if (!editor.isEditable) return false;

		const { from, to, empty } = editor.state.selection;
		if (empty) return false;

		const text = !!editor.state.doc.textBetween(from, to);
		if (!text) return false;

		return true;
	}, []);

	return (
		// A comment is article text wherever it is shown: in the article, in a floating panel, in a GES report.
		<MinimizedArticleStyled className="article">
			<ButtonStateService.Provider editor={editor}>
				<EditorContext.Provider value={{ editor }}>
					<div className={cn("flex items-center w-full min-h-7", !isNewComment && "flex-wrap")}>
						<InlineToolbar
							boundaryRef={containerRef}
							buttons={inlineToolbarButtons}
							editor={editor}
							pluginKey="comment-inline-toolbar"
							refreshOn={subscribeToInlineToolbarChanges}
							shouldShow={shouldShow}
						/>
						<InlineLinkMenu
							boundaryRef={containerRef}
							editor={editor}
							fallbackPlacements={["top", "bottom", "top-start", "bottom-start", "top-end", "bottom-end"]}
							placement="top"
						/>
						<StyledEditorContent
							className={cn(
								"flex text-sm rounded-sm focus:border-secondary-border leading-normal",
								!isNewComment && "w-full",
							)}
							data-editable={editable}
							data-qa="editor"
							data-state={isNewComment ? "new" : "old"}
							editor={editor}
						/>
						<CommentFooter
							editable={editable}
							editor={editor}
							isNewComment={isNewComment}
							maxLength={maxLength}
							onCancel={onCancel}
							onConfirm={confirm}
							sending={sending}
						/>
					</div>
				</EditorContext.Provider>
			</ButtonStateService.Provider>
		</MinimizedArticleStyled>
	);
});
