import Skeleton from "@components/Atoms/ImageSkeleton";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import type { ResourceError } from "@core-ui/ContextServices/ResourceService/errors";
import { useGetResource } from "@core-ui/ContextServices/ResourceService/hooks/useGetResource";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import useElementInViewport from "@core-ui/hooks/useElementInViewport";
import { cn } from "@core-ui/utils/cn";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import BlockCommentView from "@ext/markdown/elements/comment/edit/components/View/BlockCommentView";
import type { GanttEditHandler } from "@ext/markdown/elements/diagrams/diagrams/mermaid/gantt/useGanttDrag";
import { reportDiagramError } from "@ext/markdown/elements/diagrams/logic/diagramErrors";
import getDiagramDefaultScale from "@ext/markdown/elements/diagrams/logic/getDiagramDefaultScale";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import Diagrams from "../../../../../logic/components/Diagram/Diagrams";
import DiagramType from "../../../../../logic/components/Diagram/DiagramType";
import isSaltSource from "../diagrams/salt/isSaltSource";
import SaltDiagram from "../diagrams/salt/SaltDiagram";
import DiagramRender from "./DiagramRender";
import keepsDiagramTextSize from "./keepsDiagramTextSize";
import { useDiagramSkeletonSize } from "./useDiagramSkeletonSize";
import useOwnWidthInColumn from "./useOwnWidthInColumn";

// A diagram taller than the page goes on to the next pages at full size: ImagePaginator would shrink it to fit.
const KEEP_TEXT_SIZE_IN_PRINT = { "--pdf-min-scale": 1 } as CSSProperties;

const DIAGRAM_SKELETON_MIN_HEIGHT = "12rem";

interface DiagramDataProps {
	diagramName: DiagramType;
	src?: string;
	title?: string;
	content?: string;
	commentId?: string;
	noEm?: boolean;
	width?: string;
	height?: string;
	float?: string;
	isPrint?: boolean;
	scale?: number;
	openEditor?: () => void;
	onGanttEdit?: GanttEditHandler;
	/** Told the diagram's own width when it fits the column: the editor sizes the handle to it. */
	onOwnWidth?: (width: number | undefined) => void;
}

const ResourceDiagram = (props: DiagramDataProps) => {
	const {
		src,
		title,
		content,
		diagramName,
		openEditor,
		width,
		height,
		noEm,
		commentId,
		float,
		isPrint,
		scale,
		onGanttEdit,
		onOwnWidth,
	} = props;
	const diagramsServiceUrl = PageDataContextService.value.settings?.services?.["diagram-renderer"]?.endpoint;
	const { getBuffer } = ResourceService.value;

	const ref = useRef<HTMLDivElement | HTMLImageElement>(null);
	const containerRef = useRef<HTMLDivElement>(null);
	const [data, setData] = useState(null);
	const [isLoaded, setIsLoaded] = useState(false);
	const [error, setError] = useState<ResourceError>(null);
	const [saltSource, setSaltSource] = useState<string>(null);

	const isInViewport = useElementInViewport(containerRef, {
		rootMargin: "600px 0px",
		enabled: !isPrint,
	});

	const size = useDiagramSkeletonSize({
		width,
		height,
		scale,
		fillsColumn: !!getDiagramDefaultScale(diagramName, float),
		containerRef,
	});

	// biome-ignore lint/correctness/useExhaustiveDependencies: expected
	useEffect(() => {
		const buffer = getBuffer(src);
		if (!buffer?.byteLength) return;
		setIsLoaded(true);
		setData(buffer);
	}, []);

	useGetResource(
		async (buffer, resourceError) => {
			ErrorConfirmService.stop();
			try {
				if (resourceError) {
					reportDiagramError(resourceError, { type: diagramName, phase: "resource" });
					setSaltSource(null);
					setError(resourceError);
					setIsLoaded(true);
					ErrorConfirmService.start();
					return;
				}
				setError(null);
				const source = buffer?.toString();
				const isSalt = diagramName === DiagramType["plant-uml"] && isSaltSource(source);
				setSaltSource(isSalt ? source : null);
				if (!isSalt) setData(await new Diagrams(diagramsServiceUrl).getDiagram(diagramName, source));
			} catch (err) {
				setError(err);
			}
			ErrorConfirmService.start();

			setIsLoaded(true);
		},
		src,
		content,
		undefined,
		isPrint,
		!isInViewport,
	);

	const ownWidth = useOwnWidthInColumn(data, containerRef);
	useEffect(() => {
		onOwnWidth?.(ownWidth);
	}, [ownWidth, onOwnWidth]);
	const keepsTextSize = keepsDiagramTextSize(data, { scale, ownWidth, float });

	if (saltSource !== null) return <SaltDiagram {...props} content={saltSource} />;

	return (
		<div
			data-component="diagram"
			data-float={float && !openEditor ? float : undefined}
			data-qa="qa-diagram-data"
			data-resize-container={float && !openEditor ? true : undefined}
			data-testid={diagramName}
			ref={containerRef}
			style={isPrint && keepsTextSize ? KEEP_TEXT_SIZE_IN_PRINT : undefined}
		>
			{/* The reader's resizer row keeps the card margins inside; hold the skeleton's margins the same way. */}
			<BlockCommentView
				className={cn(
					"rounded-lg",
					!openEditor && !isLoaded && "flow-root",
					keepsTextSize && !isPrint && "wide-diagram-comment",
				)}
				commentId={commentId}
			>
				<Skeleton
					height={size?.height}
					isLoaded={isLoaded}
					style={
						isLoaded
							? undefined
							: {
									margin: "0.5em auto",
									minHeight: size?.height ? undefined : DIAGRAM_SKELETON_MIN_HEIGHT,
								}
					}
					width={size?.width}
				>
					<DiagramRender
						data={data}
						diagramName={diagramName}
						downloadSrc={src}
						error={error}
						float={float}
						isPrint={isPrint}
						onGanttEdit={onGanttEdit}
						openEditor={openEditor}
						ownWidth={ownWidth}
						ref={ref}
						scale={scale}
						title={title}
					/>
				</Skeleton>
			</BlockCommentView>
			{title && !error && !noEm && <em>{title}</em>}
		</div>
	);
};

const DiagramData = (props: DiagramDataProps) =>
	props.diagramName === DiagramType.salt ? <SaltDiagram {...props} /> : <ResourceDiagram {...props} />;

export default DiagramData;
