import Card, { cardTextCenter } from "../../kit/Card";
import Edge, { type EdgeEnd } from "../../kit/Edge";
import Group from "../../kit/Group";
import Label from "../../kit/Label";
import Note from "../../kit/Note";
import { DIAGRAM_CLASS, KIT_STYLE, PRESSABLE_HOVER_FILL } from "../../kit/style";
import TextLines from "../../kit/TextLines";
import Title from "../../kit/Title";
import { diagramFont, LINE_HEIGHT, NODE, TEXT_DY } from "../../kit/tokens";
import {
	ACTIVATION_WIDTH,
	CARD_HEIGHT,
	FONTS,
	FRAME_CHIP_INSET,
	NUMBER_RADIUS,
	type SequenceCard,
	type SequenceFrame,
	type SequenceHolds,
	type SequenceLayout,
	type SequenceMessageLayout,
} from "./layoutSequence";

const DIMMED_OPACITY = 0.25;

// What only a sequence diagram has: activations, step numbers, an actor.
// An activation is an opaque tint of the text colour: the stretch of the lifeline where the actor is busy.
// Its outline keeps a nested one apart from the one under it: the same tint alone merges them into one shape.
const STYLE = `.gx-sequence .gx-sequence-activation{fill:color-mix(in srgb, ${NODE.text} 18%, ${NODE.fill});stroke:${NODE.border};stroke-width:1}
.gx-sequence .gx-sequence-number-mark{fill:${NODE.text}}
.gx-sequence .gx-sequence-number{font:${diagramFont(FONTS.number)};fill:${NODE.fill}}
.gx-sequence .gx-sequence-actor{fill:none;stroke:${NODE.text};stroke-width:1.5}
.gx-sequence [data-seq-card]:hover .gx-sequence-actor{fill:${PRESSABLE_HOVER_FILL}}
.gx-sequence [data-seq-part]{transition:opacity .15s}
.gx-sequence[data-seq-focus] [data-seq-part]:not([data-seq-lit]){opacity:${DIMMED_OPACITY}}`;

// A frame or an area fades with what it holds.
const heldBy = ({ actors, steps }: SequenceHolds) => ({
	"data-seq-part": "",
	"data-seq-actors": actors.join(" ") || undefined,
	"data-seq-steps": steps.join(" ") || undefined,
});

const ActorFigure = ({ card }: { card: SequenceCard }) => (
	<g>
		<circle className="gx-sequence-actor" cx={card.x} cy={card.y + 7} r={6} />
		<path
			className="gx-sequence-actor"
			d={`M${card.x - 9} ${card.y + 30} V${card.y + 25} a9 8 0 0 1 18 0 V${card.y + 30}`}
		/>
		<TextLines
			className="gx-text-node"
			lineHeight={LINE_HEIGHT.node}
			lines={[card.name]}
			x={card.x}
			y={card.y + 38}
		/>
	</g>
);

const Participant = ({ card }: { card: SequenceCard }) => {
	if (card.kind === "actor") return <ActorFigure card={card} />;
	const shape = card.kind === "database" ? "cylinder" : "rect";
	const box = { x: card.x - card.width / 2, y: card.y, width: card.width, height: CARD_HEIGHT };
	const center = cardTextCenter(shape, box);
	return (
		<Card shape={shape} {...box}>
			<TextLines
				className="gx-text-node"
				lineHeight={LINE_HEIGHT.node}
				lines={[card.name]}
				x={center.x}
				y={center.y}
			/>
		</Card>
	);
};

const Keyword = ({
	text,
	width,
	height,
	x,
	y,
}: {
	text: string;
	width: number;
	height: number;
	x: number;
	y: number;
}) => (
	<g className="gx-sequence-keyword">
		<Label anchor="start" height={height} keyword lines={[text]} width={width} x={x} y={y} />
	</g>
);

const Condition = ({ text, x, y }: { text: string; x: number; y: number }) =>
	text ? (
		<TextLines anchor="start" className="gx-text-label" lineHeight={LINE_HEIGHT.label} lines={[text]} x={x} y={y} />
	) : null;

// Over the activations: a bar crossing a frame's corner would hide its keyword.
const FrameLabels = ({ frame }: { frame: SequenceFrame }) => {
	const chipX = frame.x + FRAME_CHIP_INSET;
	const headers = [frame, ...frame.branches];
	return (
		<g {...heldBy(frame.holds)}>
			{headers.map((header) => (
				<g key={header.y}>
					<Keyword
						height={header.keywordHeight}
						text={header.keyword}
						width={header.keywordWidth}
						x={chipX}
						y={header.y + FRAME_CHIP_INSET}
					/>
					<Condition
						text={header.label}
						x={chipX + header.keywordWidth + FRAME_CHIP_INSET}
						y={header.y + FRAME_CHIP_INSET + header.keywordHeight / 2}
					/>
				</g>
			))}
		</g>
	);
};

const messagePoints = (message: SequenceMessageLayout) =>
	message.loopX === undefined
		? ([
				[message.x1, message.y],
				[message.x2, message.y],
			] as const)
		: ([
				[message.x1, message.y],
				[message.loopX, message.y],
				[message.loopX, message.y + 22],
				[message.x2, message.y + 22],
			] as const);

// The messages carry the story of the diagram: their line is stronger than a lifeline.
const Message = ({ message, step }: { message: SequenceMessageLayout; step: number }) => {
	const { label, lines } = message;
	const head: EdgeEnd = message.head;
	return (
		<g data-seq-from={message.from} data-seq-part="" data-seq-step={step} data-seq-to={message.to}>
			<Edge
				dashed={message.line === "dotted"}
				end={head}
				points={messagePoints(message)}
				start={message.bothEnds ? head : "none"}
				strong
			/>
			{lines.some(Boolean) && (
				<Label
					anchor={label.anchor}
					height={label.height}
					lines={lines}
					width={label.width}
					x={label.anchor === "middle" ? label.x - label.width / 2 : label.x}
					y={label.y}
				/>
			)}
			{message.number && (
				<g>
					<circle
						className="gx-sequence-number-mark"
						cx={message.number.x}
						cy={message.y}
						r={NUMBER_RADIUS}
					/>
					<text
						className="gx-sequence-number"
						dy={TEXT_DY}
						textAnchor="middle"
						x={message.number.x}
						y={message.y}
					>
						{message.number.value}
					</text>
				</g>
			)}
		</g>
	);
};

const SequenceSvg = ({ layout }: { layout: SequenceLayout; id: string }) => (
	<svg
		aria-label={layout.title?.text}
		className={`${DIAGRAM_CLASS} gx-sequence`}
		data-gx-diagram="sequence"
		data-gx-scroll=""
		height={layout.height}
		role="img"
		viewBox={`0 0 ${layout.width} ${layout.height}`}
		width={layout.width}
		xmlns="http://www.w3.org/2000/svg"
	>
		<style>{`${KIT_STYLE}\n${STYLE}`}</style>
		{layout.title && <Title text={layout.title.text} x={16} y={layout.title.y} />}
		<g transform={`translate(${layout.shiftX} 0)`}>
			{layout.boxes.map(({ name, nameY, ...box }) => (
				<Group key={box.x} {...box}>
					{name && (
						<TextLines
							anchor="start"
							className="gx-text-group"
							lineHeight={LINE_HEIGHT.label}
							lines={[name]}
							x={box.x + 10}
							y={nameY}
						/>
					)}
				</Group>
			))}
			{layout.rects.map(({ holds, ...box }) => (
				<Group key={`${box.x}-${box.y}`} {...box} {...heldBy(holds)} />
			))}
			{layout.lifelines.map((line) => (
				<g data-seq-actor={line.actor} data-seq-part="" key={line.x}>
					<Edge
						dashed
						end={line.destroyed ? "cross" : "none"}
						points={[
							[line.x, line.y1],
							[line.x, line.y2],
						]}
					/>
				</g>
			))}
			{layout.frames.map((frame) => (
				<Group
					frame
					{...heldBy(frame.holds)}
					height={frame.height}
					key={`${frame.x}-${frame.y}`}
					width={frame.width}
					x={frame.x}
					y={frame.y}
				>
					{frame.branches.map((branch) => (
						<line
							className="gx-frame gx-dashed"
							key={branch.y}
							x1={frame.x}
							x2={frame.x + frame.width}
							y1={branch.y}
							y2={branch.y}
						/>
					))}
				</Group>
			))}
			{layout.cards.map((card) => (
				<g
					className="gx-pressable"
					data-seq-actor={card.id}
					data-seq-card=""
					data-seq-part=""
					key={`${card.id}-${card.y}`}
				>
					<Participant card={card} />
				</g>
			))}
			{layout.activations.map((activation) => (
				<rect
					className="gx-sequence-activation"
					data-seq-actor={activation.actor}
					data-seq-part=""
					height={activation.height}
					key={`${activation.x}-${activation.y}`}
					rx={3}
					width={ACTIVATION_WIDTH}
					x={activation.x}
					y={activation.y}
				/>
			))}
			{layout.frames.map((frame) => (
				<FrameLabels frame={frame} key={`${frame.x}-${frame.y}`} />
			))}
			{layout.notes.map(({ actors, ...note }) => (
				<g data-seq-actors={actors.join(" ")} data-seq-part="" key={`${note.x}-${note.y}`}>
					<Note {...note} />
				</g>
			))}
			{layout.messages.map((message, step) => (
				<Message key={`${message.y}-${message.x1}`} message={message} step={step} />
			))}
		</g>
	</svg>
);

export default SequenceSvg;
