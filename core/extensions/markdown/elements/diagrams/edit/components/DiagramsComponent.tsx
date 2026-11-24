import DiagramType from "@core/components/Diagram/DiagramType";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import { ArticleComponentResizer } from "@ext/article/Components/ArticleComponentResizer";
import t from "@ext/localization/locale/translate";
import { NodeViewContextableWrapper } from "@ext/markdown/core/element/NodeViewContextableWrapper";
import { BlockCaption } from "@ext/markdown/elements/article/edit/helpers/BlockCaption";
import { useBlockToolbar } from "@ext/markdown/elements/article/edit/helpers/useBlockToolbar";
import DiagramActions from "@ext/markdown/elements/diagrams/edit/components/DiagramActions";
import useGanttEdit from "@ext/markdown/elements/diagrams/edit/logic/useGanttEdit";
import { getDiagramDescriptor } from "@ext/markdown/elements/diagrams/logic/diagramDescriptors";
import getDiagramDefaultScale from "@ext/markdown/elements/diagrams/logic/getDiagramDefaultScale";
import getNaturalSize from "@ext/markdown/elements/diagrams/logic/getNaturalSize";
import { resolveFloat } from "@ext/markdown/elements/float/edit/logic/resolveFloat";
import useIsNodeSelected from "@ext/markdown/elementsUtils/useIsNodeSelected";
import type { NodeViewProps } from "@tiptap/react";
import { type ReactElement, useCallback, useRef, useState } from "react";
import DiagramData from "../../component/DiagramData";

const DIAGRAMS_ACTIONS_OPTIONS = {
	comment: true,
	float: true,
};

const DiagramComponent = (props: NodeViewProps): ReactElement => {
	const { node, editor, getPos, updateAttributes: propsUpdateAttributes } = props;
	const selected = useIsNodeSelected(editor, getPos);
	const { getBuffer } = ResourceService.value;
	const hoverElement = useRef<HTMLDivElement>(null);
	const signatureRef = useRef<HTMLTextAreaElement>(null);
	const [hasSignature, setHasSignature] = useState(node.attrs?.title?.length > 0);
	const isEditable = editor.isEditable;
	const float = resolveFloat(node.attrs.float);
	const onGanttEdit = useGanttEdit(props);
	// A mockup takes the column and scrolls when wider, as a table does: there is nothing for a size handle to do.
	// Aligned aside, it keeps its own width.
	const isSalt = node.attrs.diagramName === DiagramType.salt;
	const saltScale = float ? undefined : "100%";
	const [ownWidth, setOwnWidth] = useState<number>();
	const diagramScale = ownWidth ? `${ownWidth}px` : getDiagramDefaultScale(node.attrs.diagramName, float);
	const defaultScale = isSalt ? saltScale : diagramScale;

	const openEditor = useCallback(() => {
		if (!editor.isEditable) return;
		ModalToOpenService.setValue(getDiagramDescriptor(node.attrs.diagramName).editorModal, {
			editor,
			content: node.attrs.content ?? getBuffer(node.attrs.src)?.toString(),
			src: node.attrs.src,
			diagramName: node.attrs.diagramName,
			onClose: () => ModalToOpenService.resetValue(),
		});
	}, [editor, node.attrs.content, node.attrs.src, node.attrs.diagramName, getBuffer]);

	const getNewSize = useCallback(() => {
		if (!node.attrs.data || !node.attrs.src) return;
		const { width, height } = getNaturalSize(getBuffer(node.attrs.src).toString());
		if (!width || !height) return;
		return { width: `${width}px`, height: `${height}px` };
	}, [node.attrs.src, getBuffer, node.attrs.data]);

	const updateAttributes = useCallback(
		(attributes: Record<string, unknown>) => {
			const newSize = getNewSize();
			if (newSize) {
				attributes.width = newSize.width;
				attributes.height = newSize.height;
			}

			propsUpdateAttributes(attributes);
		},
		[getNewSize, propsUpdateAttributes],
	);

	const saveResize = useCallback(
		(resize: string) => {
			updateAttributes({ scale: resize });
		},
		[updateAttributes],
	);

	useBlockToolbar(
		props,
		isEditable && (
			<DiagramActions
				editor={editor}
				hasSignature={hasSignature}
				node={node}
				openEditor={openEditor}
				setHasSignature={setHasSignature}
				signatureRef={signatureRef}
			/>
		),
		DIAGRAMS_ACTIONS_OPTIONS,
	);

	return (
		<NodeViewContextableWrapper
			aria-label={t("diagram.name")}
			data-component="diagram"
			data-drag-handle
			data-float={float ? float : undefined}
			data-resize-container
			props={props}
			ref={hoverElement}
			role="figure"
		>
			<ArticleComponentResizer
				defaultScale={defaultScale}
				disabled={!isEditable || isSalt}
				onChange={saveResize}
				scale={isSalt ? undefined : node.attrs.scale}
				selected={selected}
			>
				<>
					<DiagramData
						commentId={node.attrs.comment?.id}
						content={node.attrs.content}
						diagramName={node.attrs.diagramName}
						float={float}
						height={node.attrs.height}
						noEm={isEditable}
						onGanttEdit={onGanttEdit}
						onOwnWidth={setOwnWidth}
						openEditor={openEditor}
						scale={node.attrs.scale}
						src={node.attrs.src}
						title={node.attrs.title}
						width={node.attrs.width}
					/>
					<BlockCaption
						editor={editor}
						getPos={getPos}
						setVisible={setHasSignature}
						signatureRef={signatureRef}
						text={node.attrs.title}
						updateAttributes={updateAttributes}
						visible={hasSignature}
					/>
				</>
			</ArticleComponentResizer>
		</NodeViewContextableWrapper>
	);
};
export default DiagramComponent;
