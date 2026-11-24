import { DEFAULT_MAX_ZOOM_SCALE } from "@components/Atoms/Image/modalImage/getMaxZoomScale";
import { getSvgViewBoxSize } from "@components/Atoms/Image/modalImage/getSvgAspectRatio";
import Header from "@components/Atoms/Image/modalImage/Header";
import { MediaAnimation } from "@components/Atoms/Image/modalImage/MediaAnimation";
import MediaRenderer from "@components/Atoms/Image/modalImage/MediaRenderer";
import { useBreakpoint } from "@core-ui/hooks/useBreakpoint";
import { cn } from "@core-ui/utils/cn";
import type { ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import t from "@ext/localization/locale/translate";
import type { ImageObject } from "@ext/markdown/elements/image/edit/model/imageEditorTypes";
import { Overlay } from "@ui-kit/Overlay";
import {
	type CSSProperties,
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
	modalStyle?: CSSProperties;
	modalEdit?: () => void;
	onDownload?: () => void;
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
		modalStyle,
		modalEdit,
		onDownload,
		title,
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
		// The toolbar of the selected block stops Escape on the window's capture phase; a listener there still hears it.
		window.addEventListener("keydown", onKeyDown, { capture: true });

		return () => {
			window.removeEventListener("keydown", onKeyDown, { capture: true });
		};
	}, [onKeyDown]);

	const onModalClick = useCallback(
		(event: MouseEvent<HTMLDivElement>) => {
			const target = event.target as HTMLElement;
			if (!target.classList.contains("transform-wrapper")) return;
			closeModal();
		},
		[closeModal],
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
				<MediaAnimation isClosing={isClosing}>
					<MediaRenderer
						id={id}
						modalStyle={modalStyle}
						objects={objects}
						onMaxScaleChange={setMaxScale}
						openedElement={openedElement}
						src={src}
						svg={svg}
					/>
				</MediaAnimation>
			</TransformWrapper>
			{title && <MediaDescription>{title}</MediaDescription>}
		</div>
	);
};

export default memo(MediaPreview);
