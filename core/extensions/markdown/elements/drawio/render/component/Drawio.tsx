import Image from "@components/Atoms/Image/Image";
import IsolatedSvg from "@components/Atoms/Image/IsolatedSvg";
import type MediaPreview from "@components/Atoms/Image/modalImage/MediaPreview";
import { sanitizeSvgMarkup } from "@components/Atoms/Image/sanitizeSvg";
import Skeleton from "@components/Atoms/ImageSkeleton";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import type { ResourceError } from "@core-ui/ContextServices/ResourceService/errors";
import { useGetResource } from "@core-ui/ContextServices/ResourceService/hooks/useGetResource";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import { useAdjustedElementSize } from "@core-ui/hooks/useAdjustedElementSize";
import { useDoubleTap } from "@core-ui/hooks/useDoubleTap";
import useElementInViewport from "@core-ui/hooks/useElementInViewport";
import useObjectUrl from "@core-ui/hooks/useObjectUrl";
import { resolveFileKind } from "@core-ui/utils/resolveFileKind";
import { ArticleComponentResizer } from "@ext/article/Components/ArticleComponentResizer";
import { BlockFrame } from "@ext/markdown/core/element/BlockFrame";
import BlockCommentView from "@ext/markdown/elements/comment/edit/components/View/BlockCommentView";
import DiagramError from "@ext/markdown/elements/diagrams/component/DiagramError";
import {
	type ComponentProps,
	forwardRef,
	type MutableRefObject,
	type ReactElement,
	useCallback,
	useRef,
	useState,
} from "react";

interface DrawioProps {
	id: string;
	src: string;
	title: string;
	width: string;
	height: string;
	openEditor?: () => void;
	noEm?: boolean;
	scale?: number;
	commentId?: string;
	isPrint?: boolean;
}

const DRAWIO_SKELETON_MIN_HEIGHT = "12rem";
const DRAWIO_MODAL_CLASS_NAME = "bg-[var(--color-diagram-bg)] rounded-[var(--radius-large)] p-5";

interface DrawioSvgProps {
	id: string;
	src: string;
	svg: string;
	title: string;
	openEditor?: () => void;
	elementRef: MutableRefObject<HTMLElement>;
}

const DrawioSvg = ({ id, src, svg, title, openEditor, elementRef }: DrawioSvgProps): ReactElement => {
	const { id: resourceId, provider: resourceProvider } = ResourceService.value;

	const openPreview = useCallback(() => {
		ModalToOpenService.setValue<ComponentProps<typeof MediaPreview>>(ModalToOpen.MediaPreview, {
			id: src,
			svg,
			title,
			downloadSrc: src,
			resourceId,
			resourceProvider,
			openedElement: elementRef,
			objects: [],
			modalEdit: openEditor,
			modalClassName: DRAWIO_MODAL_CLASS_NAME,
			onClose: () => {
				ModalToOpenService.resetValue();
			},
		});
	}, [src, svg, title, resourceId, resourceProvider, elementRef, openEditor]);

	const { onDoubleClick } = useDoubleTap({
		onDoubleTap: openPreview,
		elementRef,
		delay: 300,
		threshold: 50,
	});

	return (
		<IsolatedSvg
			alt={title}
			className="w-full"
			id={id}
			onDoubleClick={onDoubleClick}
			ref={elementRef as MutableRefObject<HTMLDivElement>}
			svg={svg}
		/>
	);
};

const Drawio = forwardRef((props: DrawioProps, refT: MutableRefObject<HTMLElement>): ReactElement => {
	const { id, src, title, width, height, openEditor, noEm, commentId, isPrint, scale } = props;

	const internalRef = useRef<HTMLElement>(null);
	const ref = refT || internalRef;
	const parentRef = useRef<HTMLDivElement>(null);
	const isInViewport = useElementInViewport(parentRef, {
		rootMargin: "600px 0px",
		enabled: !isPrint,
	});

	const { url: imageSrc, setBlob, clear: clearBlob } = useObjectUrl();
	const [svg, setSvg] = useState<string | null>(null);
	const [isLoaded, setIsLoaded] = useState<boolean>(false);
	const [error, setError] = useState<ResourceError>(null);

	const onLoad = () => {
		if (!imageSrc) return;
		setIsLoaded(true);
	};

	const getParentWidth = useCallback(() => parentRef.current?.clientWidth ?? 0, []);
	const getOffset = useCallback(() => {
		if (!ref.current?.parentElement) return 0;
		const computedStyle = window.getComputedStyle(ref.current.parentElement);
		return parseFloat(computedStyle.marginTop) + parseFloat(computedStyle.paddingTop);
	}, [ref]);

	const size = useAdjustedElementSize({ width, height, scale, getParentWidth, getOffset });

	useGetResource(
		(buffer, resourceError) => {
			if (resourceError) {
				clearBlob();
				setSvg(null);
				setIsLoaded(false);
				return setError(resourceError);
			}
			setError(null);
			// Clear cached data URI left by DiagramEditor so the next edit reads the latest resource buffer.
			ref.current?.removeAttribute("data");

			const fileKind = resolveFileKind(buffer);
			if (fileKind === "image/svg+xml") {
				const sanitized = sanitizeSvgMarkup(new TextDecoder().decode(buffer));
				if (sanitized) {
					clearBlob();
					setSvg(sanitized);
					setIsLoaded(true);
					return;
				}
			}

			setSvg(null);
			setIsLoaded(false);
			setBlob(new Blob([buffer as BlobPart], { type: fileKind }));
		},
		src,
		undefined,
		undefined,
		isPrint,
		!isInViewport,
	);

	if (!src || error) return <DiagramError diagramName="diagrams.net" error={error} />;

	const diagram = (
		<BlockCommentView className="rounded-lg" commentId={commentId}>
			<Skeleton
				height={size?.height}
				isLoaded={isLoaded}
				style={!isLoaded && !size?.height ? { minHeight: DRAWIO_SKELETON_MIN_HEIGHT } : undefined}
				width="100%"
			>
				<BlockFrame asChild>
					<div className="w-full bg-[var(--color-diagram-bg)] rounded-[var(--radius-large)] [&_img]:bg-transparent [&_img]:!shadow-none [&_img]:w-full">
						<div className="drawio flex justify-center px-[0.8em] py-[0.5em]">
							{svg ? (
								<DrawioSvg
									elementRef={ref}
									id={id}
									openEditor={openEditor}
									src={src}
									svg={svg}
									title={title}
								/>
							) : (
								<Image
									id={id}
									modalClassName={DRAWIO_MODAL_CLASS_NAME}
									modalEdit={openEditor}
									modalTitle={title}
									onLoad={onLoad}
									realSrc={src}
									ref={ref as MutableRefObject<HTMLImageElement>}
									src={imageSrc}
								/>
							)}
						</div>
					</div>
				</BlockFrame>
			</Skeleton>
		</BlockCommentView>
	);

	return (
		<div
			data-qa="qa-drawio"
			data-resize-container={openEditor ? true : undefined}
			data-testid="drawio"
			ref={parentRef}
		>
			{openEditor ? (
				diagram
			) : (
				<ArticleComponentResizer disabled isPrint={isPrint} scale={scale}>
					{diagram}
				</ArticleComponentResizer>
			)}

			{title && !noEm && <em>{title}</em>}
		</div>
	);
});

export default Drawio;
