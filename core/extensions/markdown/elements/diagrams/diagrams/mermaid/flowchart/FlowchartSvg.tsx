import Card, { cardTextCenter } from "../../kit/Card";
import Edge, { type EdgeEnd } from "../../kit/Edge";
import Group from "../../kit/Group";
import Label from "../../kit/Label";
import { DIAGRAM_CLASS, KIT_STYLE } from "../../kit/style";
import TextLines from "../../kit/TextLines";
import Title from "../../kit/Title";
import { GROUP, NODE, TITLE_BAND } from "../../kit/tokens";
import type { FlowchartEnd, FlowchartPaint, FlowchartShape } from "./getFlowchartModel";
import {
	type FlowchartClusterLayout,
	type FlowchartEdgeLayout,
	type FlowchartLayout,
	type FlowchartNodeLayout,
	type FlowchartText,
	MARGIN,
	type Point,
	QUADS,
} from "./layoutFlowchart";

interface Frame {
	left: number;
	top: number;
	right: number;
	bottom: number;
	y: number;
	slant: number;
}

// Outlines with five and six sides, corner by corner from the top left.
const POLYGONS: Partial<Record<FlowchartShape, (frame: Frame) => Point[]>> = {
	hexagon: ({ left, top, right, bottom, y, slant }) => [
		[left + slant / 2, top],
		[right - slant / 2, top],
		[right, y],
		[right - slant / 2, bottom],
		[left + slant / 2, bottom],
		[left, y],
	],
	odd: ({ left, top, right, bottom, y, slant }) => [
		[left, top],
		[right, top],
		[right, bottom],
		[left, bottom],
		[left + slant / 2, y],
	],
};

const quad =
	([topLeft, topRight, bottomRight, bottomLeft]: [number, number, number, number]) =>
	({ left, top, right, bottom, slant }: Frame): Point[] => [
		[left + topLeft * slant, top],
		[right - topRight * slant, top],
		[right - bottomRight * slant, bottom],
		[left + bottomLeft * slant, bottom],
	];

const TEXT_CLASS: Record<FlowchartText["kind"], string> = {
	node: "gx-text-node",
	question: "gx-text-label",
	label: "gx-text-label",
	cluster: "gx-text-group",
};

const Text = ({
	text,
	x,
	y,
	anchor,
	onAccent,
}: {
	text: FlowchartText;
	x: number;
	y: number;
	anchor?: "start";
	onAccent?: boolean;
}) => (
	<TextLines
		anchor={anchor}
		className={onAccent ? `${TEXT_CLASS[text.kind]} gx-on-accent` : TEXT_CLASS[text.kind]}
		lineHeight={text.lineHeight}
		lines={text.lines}
		x={x}
		y={y}
	/>
);

const paintOf = (paint: FlowchartPaint | undefined) => ({
	tone: paint?.tone,
	accent: paint?.accent,
	dashed: paint?.dashed,
	thick: paint?.thick,
});

const Node = ({ node }: { node: FlowchartNodeLayout }) => {
	const { x, y, width, height, shape } = node;
	const box = { x: x - width / 2, y: y - height / 2, width, height };
	const frame = { left: box.x, top: box.y, right: box.x + width, bottom: box.y + height, y, slant: height / 2 };
	const outline = POLYGONS[shape] ?? (QUADS[shape] && quad(QUADS[shape]));
	const paint = paintOf(node.paint);
	const face = cardTextCenter(shape === "cylinder" ? "cylinder" : "rect", box);
	const text = <Text onAccent={paint.accent} text={node.text} x={face.x} y={face.y} />;
	const props = { ...box, ...paint, "data-flowchart-node": node.id };
	if (outline)
		return (
			<Card {...props} points={outline(frame)}>
				{text}
			</Card>
		);
	switch (shape) {
		case "stadium":
		case "cylinder":
		case "circle":
		case "doublecircle":
			return (
				<Card {...props} shape={shape}>
					{text}
				</Card>
			);
		case "diamond":
			return (
				<Card {...props} shape="question">
					{text}
				</Card>
			);
		case "subroutine":
			return (
				<Card {...props} radius={NODE.radius / 2} shape={shape}>
					{text}
				</Card>
			);
		default:
			return <Card {...props}>{text}</Card>;
	}
};

const END: Record<FlowchartEnd, EdgeEnd> = { arrow: "chevron", circle: "circle", cross: "cross", none: "none" };

const Line = ({ edge }: { edge: FlowchartEdgeLayout }) => (
	<Edge
		dashed={edge.stroke === "dotted"}
		data-flowchart-edge={`${edge.from}>${edge.to}`}
		end={END[edge.end]}
		points={edge.points}
		start={END[edge.start]}
		thick={edge.stroke === "thick" || edge.thick}
		tone={edge.tone}
	/>
);

const Cluster = ({ cluster }: { cluster: FlowchartClusterLayout }) => {
	const left = cluster.x - cluster.width / 2;
	const top = cluster.y - cluster.height / 2;
	return (
		<Group
			data-flowchart-cluster={cluster.id}
			height={cluster.height}
			width={cluster.width}
			x={left}
			y={top}
			{...paintOf(cluster.paint)}
		>
			<Text anchor="start" text={cluster.text} x={left + GROUP.radius} y={top + TITLE_BAND.group / 2} />
		</Group>
	);
};

const FlowchartSvg = ({ layout }: { layout: FlowchartLayout }) => (
	<svg
		aria-label={layout.title?.text}
		className={`gx-flowchart ${DIAGRAM_CLASS}`}
		data-gx-diagram="flowchart"
		data-qa="flowchart"
		role="img"
		style={{ maxWidth: layout.width }}
		viewBox={`0 0 ${layout.width} ${layout.height}`}
		width="100%"
		xmlns="http://www.w3.org/2000/svg"
	>
		<style>{KIT_STYLE}</style>
		{layout.title && <Title text={layout.title.text} x={MARGIN} y={layout.title.y} />}
		{layout.clusters.map((cluster) => (
			<Cluster cluster={cluster} key={cluster.id} />
		))}
		{layout.edges.map((edge) => (
			<Line edge={edge} key={edge.id} />
		))}
		{layout.nodes.map((node) => (
			<Node key={node.id} node={node} />
		))}
		{layout.edges.map(
			(edge) =>
				edge.label && (
					<Label
						height={edge.label.height}
						key={edge.id}
						lines={edge.label.text.lines}
						width={edge.label.width}
						x={edge.label.x - edge.label.width / 2}
						y={edge.label.y - edge.label.height / 2}
					/>
				),
		)}
	</svg>
);

export default FlowchartSvg;
