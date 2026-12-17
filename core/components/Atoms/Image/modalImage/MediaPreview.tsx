import { DEFAULT_MAX_ZOOM_SCALE } from "@components/Atoms/Image/modalImage/getMaxZoomScale";
import { getSvgViewBoxSize } from "@components/Atoms/Image/modalImage/getSvgAspectRatio";
import Header, { GlassHeaderActions } from "@components/Atoms/Image/modalImage/Header";
import { MediaAnimation } from "@components/Atoms/Image/modalImage/MediaAnimation";
import MediaRenderer from "@components/Atoms/Image/modalImage/MediaRenderer";
import { useBreakpoint } from "@core-ui/hooks/useBreakpoint";
import { cn } from "@core-ui/utils/cn";
import type { ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import t from "@ext/localization/locale/translate";
import type { ImageObject } from "@ext/markdown/elements/image/edit/model/imageEditorTypes";
import { GlassModal, type GlassModalProps } from "@ui-kit/GlassModal";
import { GlassToolbar, GlassToolbarButton, GlassToolbarIcon } from "@ui-kit/GlassToolbar";
import { Overlay } from "@ui-kit/Overlay";
import {
	type MouseEvent,
	type MutableRefObject,
	memo,
	type ReactElement,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { type ReactZoomPanPinchRef, TransformWrapper } from "react-zoom-pan-pinch";
import { MediaDescription } from "./MediaDescription";

export const DATA_QA_LIGHTBOX = "qa-lightbox";

const BUTTON_ZOOM_STEP = 0.5;
const WHEEL_ZOOM_STEP = 0.01;

interface MediaPreviewProps {
	id: string;
	src?: string;
	svg?: string;
	openedElement?: MutableRefObject<HTMLElement>;
	onClose: () => void;
	downloadSrc?: string;
	resourceId?: string;
	resourceProvider?: ArticleProviderType;
	title?: string;
	objects?: ImageObject[];
	className?: string;
	modalClassName?: string;
	modalEdit?: () => void;
	onDownload?: () => void;
	/** Shown in a glass window named by it rather than over the dimmed app: diagrams. */
	frame?: Pick<GlassModalProps, "icon" | "kind" | "about" | "name">;
}

const MediaPreview = (props: MediaPreviewProps): ReactElement => {
	const {
		id,
		className,
		objects,
		src,
		svg,
		downloadSrc,
		resourceId,
		resourceProvider,
		modalClassName,
		modalEdit,
		onDownload,
		title,
		frame,
		onClose,
		openedElement,
	} = props;

	const transformRef = useRef<ReactZoomPanPinchRef>();
	const [isClosing, setClosing] = useState<boolean>(false);
	const [maxScale, setMaxScale] = useState(DEFAULT_MAX_ZOOM_SCALE);
	const [scale, setScale] = useState(1);

	const breakpoint = useBreakpoint();

	const closeModal = useCallback(
		(immediately?: boolean) => {
			if (immediately) return onClose();
			setClosing(true);
			onClose?.();
		},
		[onClose],
	);

	const onKeyDown = useCallback(
		(ev: KeyboardEvent) => {
			if (ev.key === "Escape") closeModal();
		},
		[closeModal],
	);

	const zoomImage = useCallback((direction: number) => {
		if (direction < 0) {
			transformRef.current?.zoomIn(BUTTON_ZOOM_STEP);
		} else {
			transformRef.current?.zoomOut(BUTTON_ZOOM_STEP);
		}
	}, []);

	useEffect(() => {
		// The glass window closes on Escape itself.
		if (frame) return;
		// The toolbar of the selected block stops Escape on the window's capture phase; a listener there still hears it.
		window.addEventListener("keydown", onKeyDown, { capture: true });

		return () => {
			window.removeEventListener("keydown", onKeyDown, { capture: true });
		};
	}, [onKeyDown, frame]);

	const onModalClick = useCallback(
		(event: MouseEvent<HTMLDivElement>) => {
			const target = event.target as HTMLElement;
			if (!target.classList.contains("transform-wrapper")) return;
			closeModal();
		},
		[closeModal],
	);

	const media = (
		<MediaRenderer
			id={id}
			modalClassName={modalClassName}
			objects={objects}
			onMaxScaleChange={setMaxScale}
			openedElement={openedElement}
			src={src}
			svg={svg}
		/>
	);

	const zoom = (
		<TransformWrapper
			centerOnInit
			disablePadding
			doubleClick={{ mode: "reset" }}
			// A drawing with a known shape takes its size from its box: see getSvgPreviewWidth.
			initialScale={breakpoint === "sm" || getSvgViewBoxSize(svg) ? 1 : 0.8}
			maxScale={maxScale}
			minScale={0.25}
			onTransformed={(_, state) => setScale(state.scale)}
			panning={{ velocityDisabled: false, allowRightClickPan: false }}
			ref={transformRef}
			// The library adds a fixed wheel step to the scale; scaling it by the current scale keeps zoom speed even.
			wheel={{ smoothStep: WHEEL_ZOOM_STEP * scale }}
		>
			{frame ? media : <MediaAnimation isClosing={isClosing}>{media}</MediaAnimation>}
		</TransformWrapper>
	);

	if (frame)
		return (
			<GlassModal
				{...frame}
				actions={
					<GlassHeaderActions
						downloadSrc={downloadSrc}
						modalEdit={modalEdit}
						onDownload={onDownload}
						resourceId={resourceId}
						resourceProvider={resourceProvider}
						src={src}
						svg={svg}
					/>
				}
				onClose={onClose}
			>
				<div className="relative flex-1 select-none" data-qa={DATA_QA_LIGHTBOX}>
					{zoom}
					<GlassToolbar className="absolute bottom-2 left-1/2 h-8 -translate-x-1/2 p-0.5">
						<GlassToolbarButton onClick={() => zoomImage(1)} tooltipText={t("zoom-out")}>
							<GlassToolbarIcon icon="minus" />
						</GlassToolbarButton>
						<GlassToolbarButton onClick={() => zoomImage(-1)} tooltipText={t("zoom-in")}>
							<GlassToolbarIcon icon="plus" />
						</GlassToolbarButton>
					</GlassToolbar>
				</div>
			</GlassModal>
		);

	return (
		<div
			aria-label={title || t("image")}
			className={cn(
				"static flex justify-center items-center pointer-events-auto w-screen h-screen left-0 top-0 z-[var(--z-index-overlay)]",
				className,
			)}
			data-qa={DATA_QA_LIGHTBOX}
			key={downloadSrc}
			onClick={onModalClick}
			role="dialog"
		>
			<Overlay
				className={cn(
					"modal-background z-[var(--z-index-overlay)] transition-opacity duration-200",
					{
						"data-open opacity-100 pointer-events-auto": !isClosing,
						"data-closed opacity-0 pointer-events-none": isClosing,
					},
					"data-close",
				)}
				data-state={isClosing ? "closed" : "open"}
			/>
			<Header
				downloadSrc={downloadSrc}
				isClosing={isClosing}
				modalEdit={modalEdit}
				onClose={closeModal}
				onDownload={onDownload}
				resourceId={resourceId}
				resourceProvider={resourceProvider}
				src={src}
				svg={svg}
				zoomImage={zoomImage}
			/>
			{zoom}
			{title && <MediaDescription>{title}</MediaDescription>}
		</div>
	);
};

export default memo(MediaPreview);
