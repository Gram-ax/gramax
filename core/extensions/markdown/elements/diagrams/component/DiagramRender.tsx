import type MediaPreview from "@components/Atoms/Image/modalImage/MediaPreview";
import WidthWrapper from "@components/WidthWrapper/WidthWrapper";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import { cn } from "@core-ui/utils/cn";
import { ArticleComponentResizer } from "@ext/article/Components/ArticleComponentResizer";
import { BlockFrame } from "@ext/markdown/core/element/BlockFrame";
import DiagramError from "@ext/markdown/elements/diagrams/component/DiagramError";
import isGanttSvg from "@ext/markdown/elements/diagrams/diagrams/mermaid/gantt/isGanttSvg";
import useGanttDrag, {
	type GanttEditHandler,
} from "@ext/markdown/elements/diagrams/diagrams/mermaid/gantt/useGanttDrag";
import isNativeDiagramSvg from "@ext/markdown/elements/diagrams/diagrams/mermaid/native/isNativeDiagramSvg";
import isSequenceSvg from "@ext/markdown/elements/diagrams/diagrams/mermaid/sequence/isSequenceSvg";
import useSequenceFocus from "@ext/markdown/elements/diagrams/diagrams/mermaid/sequence/useSequenceFocus";
import { getDiagramDescriptor } from "@ext/markdown/elements/diagrams/logic/diagramDescriptors";
import getDiagramDefaultScale from "@ext/markdown/elements/diagrams/logic/getDiagramDefaultScale";
import withNaturalWidth from "@ext/markdown/elements/diagrams/logic/withNaturalWidth";
import { tooltipSurface } from "@ui-kit/Tooltip";
import { type ComponentProps, forwardRef, type MutableRefObject, useCallback, useMemo, useRef } from "react";
import type DiagramType from "../../../../../logic/components/Diagram/DiagramType";
import keepsDiagramTextSize from "./keepsDiagramTextSize";

interface DiagramProps {
	data?: string;
	error?: Error;
	diagramName: DiagramType;
	className?: string;
	isFull?: boolean;
	background?: boolean;
	title?: string;
	downloadSrc?: string;
	isFrozen?: boolean;
	scale?: number;
	float?: string;
	openEditor?: () => void;
	isPrint?: boolean;
	onGanttEdit?: GanttEditHandler;
	ownWidth?: number;
}

const DiagramRender = forwardRef((props: DiagramProps, ref?: MutableRefObject<HTMLDivElement>) => {
	const {
		data,
		error,
		diagramName,
		className,
		isFull,
		isFrozen,
		background = true,
		title,
		downloadSrc,
		openEditor,
		scale,
		float,
		isPrint,
		onGanttEdit,
		ownWidth,
	} = props;
	const { id: resourceId, provider: resourceProvider } = ResourceService.value;
	// Mermaid's pictures keep a light sheet in the dark theme; the diagrams Gramax draws use the theme's own colours.
	const isNative = isNativeDiagramSvg(data);
	const keepsTextSize = keepsDiagramTextSize(data, { isFull, scale, ownWidth, float });
	// Wider than the column, it goes out to the article's width and scrolls there, as a wide table does.
	const isWide = keepsTextSize && !isPrint;
	const isGanttEditable = isGanttSvg(data) && !!onGanttEdit;
	const hintRef = useRef<HTMLDivElement>(null);
	const onGanttPointerDown = useGanttDrag(hintRef, isGanttEditable ? onGanttEdit : undefined);
	const sequenceFocus = useSequenceFocus();
	const focusHandlers = isSequenceSvg(data) && !isPrint ? sequenceFocus : undefined;

	const onDoubleClick = useCallback(() => {
		ModalToOpenService.setValue<ComponentProps<typeof MediaPreview>>(ModalToOpen.MediaPreview, {
			id: diagramName,
			svg: data,
			title: title,
			downloadSrc: downloadSrc,
			resourceId,
			resourceProvider,
			openedElement: ref,
			modalEdit: openEditor,
			frame: {
				icon: getDiagramDescriptor(diagramName).icon,
				kind: getDiagramDescriptor(diagramName).label(),
				about: getDiagramDescriptor(diagramName).about?.(),
				name: title,
			},
			// Match article surface: without a light plate on dark theme, only filled shapes remain visible.
			modalClassName: cn(
				"rounded-[var(--radius-large)]",
				isNative ? "bg-transparent" : "bg-[var(--color-diagram-bg)]",
			),
			onClose: () => {
				ModalToOpenService.resetValue();
			},
		});
	}, [diagramName, data, title, downloadSrc, resourceId, resourceProvider, openEditor, ref, isNative]);

	const html = useMemo(() => (typeof data === "string" ? withNaturalWidth(data) : data), [data]);

	if (error) return <DiagramError diagramName={getDiagramDescriptor(diagramName).label()} error={error} />;

	const diagram = (
		<BlockFrame asChild>
			<div
				className={cn(
					className,
					"diagram-image flex items-center justify-center",
					isWide ? "w-max min-w-full" : "w-full",
					background && !isNative && "diagram-background",
					// Без подложки углы задаёт только этот блок: по ним идёт рамка выделения.
					isNative && "native-diagram-surface rounded-[var(--radius-large)]",
					isGanttEditable &&
						"relative [&_[data-gantt-edge]]:cursor-ew-resize [&_[data-gantt-task]:not([data-gantt-move-lock])]:cursor-move [&_[data-gantt-task]]:touch-none",
				)}
				onPointerDown={isGanttEditable ? onGanttPointerDown : undefined}
			>
				{isGanttEditable && (
					<div
						className={tooltipSurface(
							"pointer-events-none absolute left-0 top-0 z-10 whitespace-nowrap px-2 py-1.5 text-xs",
						)}
						hidden
						ref={hintRef}
					/>
				)}
				<div
					className={cn(
						className,
						!keepsTextSize && "flex w-full items-center justify-center [&>svg]:!max-h-full [&>svg]:!w-full",
						keepsTextSize && isPrint && "flex w-full justify-center [&>svg]:!max-w-full",
						isWide && "w-full [&>svg]:mx-auto [&>svg]:block",
						isNative && "native-diagram-surface",
						isFrozen && "opacity-40",
						`${diagramName}-diagram`,
						"[&>svg]:select-none [&>svg]:!bg-transparent",
						scale && !keepsTextSize && "[&>svg]:!max-w-full",
						// Mermaid sizes a label box by the label's own line height; `.article p` would make its text taller.
						"[&_foreignObject_p]:leading-[inherit]",
						isFull ? "[&>svg]:!h-full" : "[&>svg]:!h-auto",
					)}
					// biome-ignore lint/style/useNamingConvention: expected
					dangerouslySetInnerHTML={{ __html: html }}
					onClick={focusHandlers?.onClick}
					onDoubleClick={onDoubleClick}
					onPointerOut={focusHandlers?.onPointerOut}
					onPointerOver={focusHandlers?.onPointerOver}
					ref={ref}
				/>
			</div>
		</BlockFrame>
	);

	if (isWide) return <WidthWrapper data-wrapper="diagram">{diagram}</WidthWrapper>;
	if (openEditor) return diagram;

	return (
		<ArticleComponentResizer
			defaultScale={ownWidth ? `${ownWidth}px` : getDiagramDefaultScale(diagramName, float)}
			disabled={!openEditor}
			isPrint={isPrint}
			scale={scale}
		>
			{diagram}
		</ArticleComponentResizer>
	);
});

export default DiagramRender;
