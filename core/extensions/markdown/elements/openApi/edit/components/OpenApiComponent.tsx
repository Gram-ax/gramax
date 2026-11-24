import { NodeViewContextableWrapper } from "@ext/markdown/core/element/NodeViewContextableWrapper";
import { useBlockToolbar } from "@ext/markdown/elements/article/edit/helpers/useBlockToolbar";
import OpenApiActions from "@ext/markdown/elements/openApi/edit/components/OpenApiActions";
import dragFromChromeOnly from "@ext/markdown/elements/openApi/edit/logic/dragFromChromeOnly";
import OpenApi from "@ext/markdown/elements/openApi/render/OpenApi";
import type { NodeViewProps } from "@tiptap/react";
import { type ReactElement, useRef } from "react";

const OpenApiComponent = (props: NodeViewProps): ReactElement => {
	const { node, editor, updateAttributes } = props;
	const hoverElement = useRef<HTMLDivElement>(null);
	const isEditable = editor.isEditable;

	useBlockToolbar(
		props,
		isEditable && <OpenApiActions editor={editor} node={node} updateAttributes={updateAttributes} />,
		{ comment: true },
	);

	return (
		<NodeViewContextableWrapper
			data-drag-handle
			draggable={false}
			onMouseDownCapture={dragFromChromeOnly}
			props={props}
			ref={hoverElement}
		>
			<>
				<OpenApi {...node.attrs} commentId={node.attrs.comment?.id} isEditing={editor.isEditable} />
			</>
		</NodeViewContextableWrapper>
	);
};

export default OpenApiComponent;
