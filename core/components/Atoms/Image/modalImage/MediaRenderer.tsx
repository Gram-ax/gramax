import IsolatedSvg from "@components/Atoms/Image/IsolatedSvg";
import getMaxZoomScale from "@components/Atoms/Image/modalImage/getMaxZoomScale";
import getSvgAspectRatio, { getSvgViewBoxSize } from "@components/Atoms/Image/modalImage/getSvgAspectRatio";
import getSvgPreviewWidth from "@components/Atoms/Image/modalImage/getSvgPreviewWidth";
import { cn } from "@core-ui/utils/cn";
import isSafari from "@core-ui/utils/isSafari";
import t from "@ext/localization/locale/translate";
import type { ImageObject } from "@ext/markdown/elements/image/edit/model/imageEditorTypes";
import ObjectRenderer from "@ext/markdown/elements/image/render/components/ObjectRenderer";
import { type MutableRefObject, memo, useLayoutEffect, useMemo, useRef } from "react";
import { TransformComponent } from "react-zoom-pan-pinch";

interface ImageProps {
	id: string;
	objects: ImageObject[];
	src?: string;
	svg?: string;
	className?: string;
	modalClassName?: string;
	html?: string | TrustedHTML;
	openedElement?: MutableRefObject<HTMLElement>;
	onMaxScaleChange: (maxScale: number) => void;
}

export type Rect = {
	left: number;
	top: number;
	scale: number;
};

const MediaRenderer = (props: ImageProps) => {
	const { id, className, src, svg, objects = [], modalClassName, openedElement, onMaxScaleChange } = props;
	const imgRef = useRef<HTMLImageElement>(null);
	const svgRef = useRef<HTMLDivElement>(null);
	const containerRef = useRef<HTMLDivElement>(null);
	const aspectRatio = useMemo(() => getSvgAspectRatio(svg), [svg]);
	const previewWidth = useMemo(() => {
		const openedSvg =
			openedElement?.current?.querySelector("svg") ?? openedElement?.current?.shadowRoot?.querySelector("svg");
		const openedWidth = openedSvg?.getBoundingClientRect().width;
		return getSvgPreviewWidth(svg, openedWidth);
	}, [svg, openedElement]);

	useLayoutEffect(() => {
		if (!svg || !svgRef.current) return;
		onMaxScaleChange(getMaxZoomScale(svgRef.current, getSvgViewBoxSize(svg)?.width ?? 0));
	}, [svg, onMaxScaleChange]);

	return (
		<div className={cn("w-full h-full content-center justify-items-center", className)}>
			<TransformComponent
				contentClass={isSafari() ? "will-change-transform" : undefined}
				wrapperClass="transform-wrapper !w-full !h-full !absolute !top-0 !left-0"
			>
				<div
					className={cn(
						"image-container",
						svg && "image-container--svg",
						svg && !aspectRatio && "h-[80dvh] max-w-[80dvw]",
					)}
					ref={containerRef}
					style={aspectRatio ? { aspectRatio, width: previewWidth } : undefined}
				>
					{svg ? (
						<IsolatedSvg
							className={cn("h-full w-full", modalClassName)}
							fit={aspectRatio ? "fill" : "contain"}
							id={id}
							ref={svgRef}
							svg={svg}
						/>
					) : (
						<img
							alt={t("image")}
							// react-zoom-pan-pinch CSS disables pointer events on img, which hides the native "Copy image" menu.
							// Viewport units: the global img max-width: 100% resolves against the zoom library's fit-content box.
							className={cn("!pointer-events-auto max-h-dvh max-w-[100dvw]", modalClassName)}
							draggable="false"
							id={id}
							key={id}
							onLoad={(e) =>
								onMaxScaleChange(getMaxZoomScale(e.currentTarget, e.currentTarget.naturalWidth))
							}
							ref={imgRef}
							src={src}
						/>
					)}

					<div className="object-container">
						<ObjectRenderer editable={false} imageRef={imgRef} objects={objects} parentRef={containerRef} />
					</div>
				</div>
			</TransformComponent>
		</div>
	);
};

export default memo(MediaRenderer);
