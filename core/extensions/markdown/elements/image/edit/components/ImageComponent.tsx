/** biome-ignore-all lint/suspicious/noExplicitAny: it's ok */

import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import { resolveFileKind } from "@core-ui/utils/resolveFileKind";
import withObjectUrl from "@core-ui/utils/withObjectUrl";
import { NodeViewContextableWrapper } from "@ext/markdown/core/element/NodeViewContextableWrapper";
import { resolveFloat } from "@ext/markdown/elements/float/edit/logic/resolveFloat";
import Image from "@ext/markdown/elements/image/edit/components/Image";
import getNaturalSize from "@ext/markdown/elements/image/edit/logic/getNaturalSize";
import { isEmbeddedEditor } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import useIsNodeSelected from "@ext/markdown/elementsUtils/useIsNodeSelected";
import type { NodeViewProps } from "@tiptap/core";
import { type ReactElement, useCallback, useRef } from "react";

const ImageComponent = (props: NodeViewProps): ReactElement => {
	const { editor, node, getPos, updateAttributes } = props;
	const isNodeSelected = useIsNodeSelected(editor, getPos);
	const isSelected = editor.isEditable && isNodeSelected;
	const isLocked = !editor.isEditable && isEmbeddedEditor(editor);
	const hoverElement = useRef<HTMLDivElement>(null);
	const resourceService = ResourceService.value;
	const float = resolveFloat(node.attrs.float);

	// biome-ignore lint/correctness/useExhaustiveDependencies: it's ok
	const updateAttributesCallback = useCallback(
		async (attributes: Record<string, any>) => {
			if (editor.isDestroyed || isLocked) return;
			const pos = getPos();

			if (!node.attrs?.width) {
				if (!pos) return;
				const buffer = resourceService.getBuffer(node.attrs.src);

				if (buffer) {
					const newSize = await withObjectUrl(
						new Blob([buffer as BlobPart], { type: resolveFileKind(buffer) }),
						getNaturalSize,
					);
					if (newSize) {
						attributes.width = `${newSize.width}px`;
						attributes.height = `${newSize.height}px`;
					}
				}
			}

			if (!editor.isDestroyed) updateAttributes(attributes);
		},
		[editor, isLocked, getPos, updateAttributes, node.attrs?.width],
	);

	return (
		<NodeViewContextableWrapper
			data-drag-handle
			data-float={float}
			data-resize-container
			draggable={!isLocked}
			props={props}
			ref={hoverElement}
		>
			<Image
				alt={node.attrs.alt}
				commentId={node.attrs.comment?.id}
				crop={node.attrs.crop}
				editor={editor}
				getPos={getPos}
				height={node.attrs.height}
				hoverElementRef={hoverElement}
				id={node.attrs.id}
				objects={node.attrs.objects}
				scale={node.attrs.scale}
				selected={isSelected}
				src={node.attrs.src}
				title={node.attrs.title}
				updateAttributes={updateAttributesCallback}
				width={node.attrs.width}
			/>
		</NodeViewContextableWrapper>
	);
};

export default ImageComponent;
