import WidthWrapper from "@components/WidthWrapper/WidthWrapper";
import DiagramType from "@core/components/Diagram/DiagramType";
import t from "@ext/localization/locale/translate";
import { BlockFrame } from "@ext/markdown/core/element/BlockFrame";
import BlockCommentView from "@ext/markdown/elements/comment/edit/components/View/BlockCommentView";
import DiagramError from "@ext/markdown/elements/diagrams/component/DiagramError";
import { reportDiagramError } from "@ext/markdown/elements/diagrams/logic/diagramErrors";
import { useMemo } from "react";
import { DIAGRAM_CSS_VARS } from "../kit/cssVars";
import parseSaltFlow from "./parseSaltFlow";
import renderSalt from "./renderSalt";
import renderSaltFlow from "./renderSaltFlow";
import useSaltFit from "./useSaltFit";
import useSaltFlowLines from "./useSaltFlowLines";

/** A mockup, or a flow of mockups written as a PlantUML diagram. */
const renderSafely = (source: string): { html?: string; error?: Error } => {
	try {
		const flow = parseSaltFlow(source);
		return { html: flow ? renderSaltFlow(flow) : renderSalt(source) };
	} catch (error) {
		reportDiagramError(error, { type: DiagramType.salt, phase: "render" });
		return { error };
	}
};

interface SaltMockupProps {
	source: string;
	/** Shrink to the canvas when wider. Otherwise the mockup keeps its size and the canvas scrolls sideways. */
	fit?: boolean;
	/** Aligned left or right: the mockup sits beside the text at its own width. */
	floating?: boolean;
	onDoubleClick?: () => void;
}

/** The mockup on its canvas, drawn on the first render: no resource to wait for, the same HTML on the server. */
export const SaltMockup = ({ source, fit = false, floating = false, onDoubleClick }: SaltMockupProps) => {
	const { html, error } = useMemo(() => renderSafely(source ?? ""), [source]);
	const { canvasRef, frameRef } = useSaltFit(html, fit);
	useSaltFlowLines(frameRef, html);

	if (error) {
		return (
			<div className="salt-failed">
				<DiagramError diagramName={DiagramType.salt} error={error} />
				<pre>{source}</pre>
			</div>
		);
	}

	// biome-ignore lint/style/useNamingConvention: React API
	const markup = { __html: html };
	// The canvas carries the diagram kit's values: a flow draws its lines, labels, steps and notes with them.
	const canvas = (
		<BlockFrame asChild>
			<figure
				aria-label={t("diagram.names.salt")}
				className="salt-canvas"
				onDoubleClick={onDoubleClick}
				ref={canvasRef}
				style={DIAGRAM_CSS_VARS}
			>
				<div className="salt-frame" dangerouslySetInnerHTML={markup} ref={frameRef} />
			</figure>
		</BlockFrame>
	);

	// On screen a wide mockup scrolls in the same container as a wide table: into the article margins, edges fading.
	return fit || floating ? canvas : <WidthWrapper>{canvas}</WidthWrapper>;
};

interface SaltDiagramProps {
	content?: string;
	title?: string;
	commentId?: string;
	noEm?: boolean;
	float?: string;
	isPrint?: boolean;
	openEditor?: () => void;
}

/**
 * A `salt` block in the article, straight on the page: no size handle, no backdrop. A wide mockup scrolls sideways
 * at its own size, like a table; paper has no scroll, so a page shrinks it.
 */
const SaltDiagram = (props: SaltDiagramProps) => {
	const { content, title, commentId, noEm, float, isPrint, openEditor } = props;

	return (
		<div
			data-component="diagram"
			data-float={float && !openEditor ? float : undefined}
			data-qa="qa-diagram-data"
			data-resize-container={float && !openEditor ? true : undefined}
			data-testid={DiagramType.salt}
		>
			<BlockCommentView className="rounded-lg" commentId={commentId}>
				<SaltMockup
					fit={Boolean(isPrint)}
					floating={Boolean(float)}
					onDoubleClick={openEditor}
					source={content}
				/>
			</BlockCommentView>
			{title && !noEm && <em>{title}</em>}
		</div>
	);
};

export default SaltDiagram;
