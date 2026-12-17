import { ArticleComponentResizer } from "@ext/article/Components/ArticleComponentResizer";
import { NodeViewContextableWrapper } from "@ext/markdown/core/element/NodeViewContextableWrapper";
import { BlockCaption } from "@ext/markdown/elements/article/edit/helpers/BlockCaption";
import { useBlockToolbar } from "@ext/markdown/elements/article/edit/helpers/useBlockToolbar";
import { resolveFloat } from "@ext/markdown/elements/float/edit/logic/resolveFloat";
import VideoActions from "@ext/markdown/elements/video/edit/components/VideoActions";
import usePlayerPointer from "@ext/markdown/elements/video/edit/logic/usePlayerPointer";
import useVideoBlock from "@ext/markdown/elements/video/edit/logic/useVideoBlock";
import getVideoLayout from "@ext/markdown/elements/video/logic/getVideoLayout";
import { getVideoResizerClassName } from "@ext/markdown/elements/video/render/components/videoComponentStyles";
import useIsNodeSelected from "@ext/markdown/elementsUtils/useIsNodeSelected";
import type { NodeViewProps } from "@tiptap/react";
import { type ReactElement, useRef, useState } from "react";
import Video from "../../render/components/Video";

const EditVideo = (props: NodeViewProps): ReactElement => {
	const { editor, node, getPos } = props;
	const selected = useIsNodeSelected(editor, getPos);
	const isEditable = editor.isEditable;
	const hoverElement = useRef<HTMLDivElement>(null);
	const signatureRef = useRef<HTMLTextAreaElement>(null);
	const [hasSignature, setHasSignature] = useState(isEditable && node.attrs?.title?.length > 0);
	const { updateAttributes, aspectRatio, onSize, uploading, fileInput, filePicker } = useVideoBlock(props);
	// The same selection as the frame: the view's `selected` goes stale once the block moves with a list item.
	const playerPointer = usePlayerPointer({ editor, getPos, selected });
	const layout = getVideoLayout(node.attrs.path);
	const float = resolveFloat(node.attrs.float);

	useBlockToolbar(
		props,
		isEditable && (
			<VideoActions
				editor={editor}
				getPos={getPos}
				hasSignature={hasSignature}
				node={node}
				setHasSignature={setHasSignature}
				signatureRef={signatureRef}
				updateAttributes={updateAttributes}
				upload={filePicker}
			/>
		),
		{ comment: true, float: true },
	);

	return (
		<NodeViewContextableWrapper
			data-component="video"
			data-drag-handle
			data-float={float}
			data-resize-container
			draggable={true}
			props={props}
			ref={hoverElement}
			{...playerPointer}
		>
			{isEditable && fileInput && <input {...fileInput} hidden type="file" />}
			<ArticleComponentResizer
				aspectRatio={aspectRatio ?? (layout === "vertical" ? 9 / 16 : undefined)}
				className={getVideoResizerClassName(layout)}
				defaultScale={layout === "vertical" && !float ? undefined : "100%"}
				disabled={!isEditable}
				float={float}
				onChange={(scale: string) => updateAttributes({ scale })}
				scale={node.attrs.scale}
				selected={selected}
			>
				<>
					<Video
						commentId={node.attrs.comment?.id}
						cover={node.attrs.cover}
						coverSrc={node.attrs.coverSrc}
						height={node.attrs.height}
						inEditor
						isEditable={isEditable}
						noEm={isEditable}
						onSize={onSize}
						path={node.attrs.path}
						scale={node.attrs.scale}
						staticSrc={node.attrs.staticSrc}
						title={node.attrs.title}
						upload={uploading}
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
export default EditVideo;
