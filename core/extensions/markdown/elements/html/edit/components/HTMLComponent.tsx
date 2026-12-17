import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { ArticleComponentResizer } from "@ext/article/Components/ArticleComponentResizer";
import t from "@ext/localization/locale/translate";
import { NodeViewContextableWrapper } from "@ext/markdown/core/element/NodeViewContextableWrapper";
import { useBlockToolbar } from "@ext/markdown/elements/article/edit/helpers/useBlockToolbar";
import BlockCommentView from "@ext/markdown/elements/comment/edit/components/View/BlockCommentView";
import HTMLActions from "@ext/markdown/elements/html/edit/components/HTMLActions";
import { useResolveHtmlOptions } from "@ext/markdown/elements/html/logic/useResolveHtmlOptions";
import HTML from "@ext/markdown/elements/html/render/components/HTML";
import type HTMLPreview from "@ext/markdown/elements/html/render/components/HTMLPreview";
import useIsNodeSelected from "@ext/markdown/elementsUtils/useIsNodeSelected";
import type { NodeViewProps } from "@tiptap/core";
import { type ComponentProps, type ReactElement, useCallback, useRef } from "react";

const HTMLComponent = (props: NodeViewProps): ReactElement => {
	const { node, editor, getPos, updateAttributes } = props;
	const selected = useIsNodeSelected(editor, getPos);
	const hoverElement = useRef<HTMLDivElement>(null);
	const isEditable = editor.isEditable;
	const { theme } = useResolveHtmlOptions();
	const openPreview = useCallback(() => {
		ModalToOpenService.setValue<ComponentProps<typeof HTMLPreview>>(ModalToOpen.HTMLPreview, {
			content: node.attrs.content,
			theme,
			open: true,
			closeLabel: t("close"),
			onOpenChange: (open) => {
				if (!open) ModalToOpenService.resetValue();
			},
		});
	}, [node.attrs.content, theme]);

	const openEditor = useCallback(() => {
		ModalToOpenService.setValue(ModalToOpen.HTMLEditor, {
			content: node.attrs.content,
			onSave: (content: string) => {
				if (!editor || editor.isDestroyed) return;
				editor.commands.updateAttributes("html", { content: content.length === 0 ? "<p>HTML</p>" : content });
			},
			onClose: () => ModalToOpenService.resetValue(),
		});
	}, [editor, node?.attrs?.content]);

	const saveResize = useCallback(
		(resize: string) => {
			updateAttributes({ scale: resize });
		},
		[updateAttributes],
	);

	useBlockToolbar(props, isEditable && <HTMLActions openEditor={openEditor} openPreview={openPreview} />, {
		comment: true,
	});

	return (
		<NodeViewContextableWrapper
			as={"div"}
			data-component="html"
			data-qa="qa-html"
			data-resize-container
			props={props}
			ref={hoverElement}
		>
			<ArticleComponentResizer
				defaultScale="100%"
				disabled={!isEditable}
				onChange={saveResize}
				scale={node.attrs.scale}
				selected={selected}
			>
				<>
					<BlockCommentView commentId={node.attrs?.comment?.id}>
						<HTML content={node.attrs.content} inEditor />
					</BlockCommentView>
				</>
			</ArticleComponentResizer>
		</NodeViewContextableWrapper>
	);
};

export default HTMLComponent;
