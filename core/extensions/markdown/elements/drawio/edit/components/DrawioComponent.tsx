/** biome-ignore-all lint/suspicious/noExplicitAny: it's ok */
/** biome-ignore-all lint/correctness/useExhaustiveDependencies: it's ok */

import FetchService from "@core-ui/ApiServices/FetchService";
import AppBusy from "@core-ui/AppBusy";
import { Base64ToDataImage, DataImageToBase64, isDataImage } from "@core-ui/Base64Converter";
import ArticlePropsService from "@core-ui/ContextServices/ArticleProps";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { resolveFileKind } from "@core-ui/utils/resolveFileKind";
import withObjectUrl from "@core-ui/utils/withObjectUrl";
import { ArticleComponentResizer } from "@ext/article/Components/ArticleComponentResizer";
import { NodeViewContextableWrapper } from "@ext/markdown/core/element/NodeViewContextableWrapper";
import { BlockCaption } from "@ext/markdown/elements/article/edit/helpers/BlockCaption";
import { useBlockToolbar } from "@ext/markdown/elements/article/edit/helpers/useBlockToolbar";
import DrawioActions from "@ext/markdown/elements/drawio/edit/components/DrawioActions";
import getDrawioID from "@ext/markdown/elements/drawio/edit/logic/getDrawioID";
import useDrawioEditor from "@ext/markdown/elements/drawio/edit/logic/useDrawioEditor";
import getNaturalSize from "@ext/markdown/elements/image/edit/logic/getNaturalSize";
import { getEditorContext } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import useIsNodeSelected from "@ext/markdown/elementsUtils/useIsNodeSelected";
import type { NodeViewProps } from "@tiptap/react";
import { type ReactElement, useCallback, useRef, useState } from "react";
import Drawio from "../../render/component/Drawio";

const DrawioComponent = (props: NodeViewProps): ReactElement => {
	const { node, getPos, editor, updateAttributes } = props;
	const selected = useIsNodeSelected(editor, getPos);
	const isEditable = editor.isEditable;
	const nodeSrc: string = node.attrs.src;
	const hoverElement = useRef<HTMLDivElement>(null);
	const signatureRef = useRef<HTMLTextAreaElement>(null);
	const refT = useRef<HTMLElement>(null);
	const [hasSignature, setHasSignature] = useState(isEditable && node.attrs.title?.length > 0);

	const apiUrlCreator = useApiUrlCreator();
	const pageDataContext = PageDataContextService.value;
	const articleProps = ArticlePropsService.value ?? getEditorContext(editor).articleProps;
	const resourceService = ResourceService.value;
	const { getBuffer, setResource } = resourceService;

	const setImgData = useCallback(() => {
		const elem = refT.current;
		if (!elem) return;
		const attr = elem.nodeName.toLowerCase() === "img" ? "src" : "data";
		const imageData = elem.getAttribute(attr);
		if (!isDataImage(imageData)) {
			const buffer = getBuffer(nodeSrc);
			if (!buffer?.byteLength) return;
			elem.setAttribute(attr, Base64ToDataImage(buffer.toString("base64")));
		}
	}, [nodeSrc, getBuffer]);

	const saveCallBack = useCallback(
		async (data: string) => {
			const newBase64Img = DataImageToBase64(data);
			const buffer = Buffer.from(newBase64Img, "base64");
			await setResource(nodeSrc, buffer, undefined, true);
			updateAttributes({});
		},
		[nodeSrc, setResource],
	);

	const openEditor = useDrawioEditor({
		diagramsServiceUrl: pageDataContext.settings?.services?.["diagram-renderer"]?.endpoint,
		imgRef: refT,
		saveCallBack,
		setImgData: () => {
			setImgData();
		},
	});

	const updateAttributesCallback = useCallback(
		async (attributes: Record<string, any>) => {
			await AppBusy.run("save", async () => {
				const url = apiUrlCreator.getArticleResource(node.attrs.src);
				const buffer = resourceService.isEmbedded
					? (await resourceService.getResource(node.attrs.src)).buffer
					: await FetchService.fetch(url).then((res) => (res.ok ? res.buffer() : undefined));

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

				updateAttributes(attributes);
			});
		},
		[node, apiUrlCreator, resourceService, updateAttributes],
	);

	const saveResize = useCallback(
		(resize: string) => {
			void updateAttributesCallback({ scale: resize });
		},
		[updateAttributesCallback],
	);

	useBlockToolbar(
		props,
		isEditable && (
			<DrawioActions
				editor={editor}
				hasSignature={hasSignature}
				node={node}
				openEditor={openEditor}
				setHasSignature={setHasSignature}
				signatureRef={signatureRef}
			/>
		),
		{ comment: true },
	);

	return (
		<NodeViewContextableWrapper
			data-component="drawio"
			data-drag-handle
			data-qa="qa-drawio"
			data-resize-container
			draggable={true}
			props={props}
			ref={hoverElement}
		>
			<ArticleComponentResizer
				disabled={!isEditable}
				onChange={saveResize}
				scale={node.attrs.scale}
				selected={selected}
			>
				<>
					<Drawio
						commentId={node.attrs.comment?.id}
						height={node.attrs.height}
						id={getDrawioID(nodeSrc, articleProps.logicPath)}
						noEm={isEditable}
						openEditor={openEditor}
						ref={refT}
						scale={node.attrs.scale}
						src={nodeSrc}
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

export default DrawioComponent;
