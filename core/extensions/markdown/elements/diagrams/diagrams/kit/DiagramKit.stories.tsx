import type { Meta, StoryObj } from "@storybook/react-vite";
import type { CSSProperties, ReactNode } from "react";
import Card, { type CardShape, cardTextCenter } from "./Card";
import { DIAGRAM_CSS_VARS } from "./cssVars";
import Edge from "./Edge";
import Group from "./Group";
import Label from "./Label";
import Note from "./Note";
import { DIAGRAM_CLASS, KIT_STYLE } from "./style";
import TextLines from "./TextLines";
import Title from "./Title";
import { LINE_HEIGHT, TONES, type Tone } from "./tokens";

const WIDTH = 760;

const Row = ({ y, name, children }: { y: number; name: string; children: ReactNode }) => (
	<g>
		<text className="gx-text-group" x={0} y={y}>
			{name}
		</text>
		{children}
	</g>
);

const NodeText = ({
	x,
	y,
	width,
	height,
	text,
	shape = "rect",
}: {
	x: number;
	y: number;
	width: number;
	height: number;
	text: string;
	shape?: CardShape;
}) => {
	const center = cardTextCenter(shape, { x, y, width, height });
	return (
		<TextLines className="gx-text-node" lineHeight={LINE_HEIGHT.node} lines={[text]} x={center.x} y={center.y} />
	);
};

const Cards = () => {
	const shapes = [
		{ x: 0, shape: "rect", text: "Шаг" },
		{ x: 110, shape: "stadium", text: "Старт" },
		{ x: 220, shape: "cylinder", text: "База" },
	] as const;
	return (
		<Row name="Карточки" y={44}>
			{shapes.map(({ x, shape, text }) => (
				<Card height={40} key={shape} shape={shape} width={96} x={x} y={60}>
					<NodeText height={40} shape={shape} text={text} width={96} x={x} y={60} />
				</Card>
			))}
			<Card height={56} shape="circle" width={56} x={340} y={52}>
				<NodeText height={56} text="Круг" width={56} x={340} y={52} />
			</Card>
			<Card
				height={40}
				points={[
					[420, 80],
					[440, 60],
					[516, 60],
					[536, 80],
					[516, 100],
					[440, 100],
				]}
				width={116}
				x={420}
				y={60}
			>
				<NodeText height={40} text="Подготовка" width={116} x={420} y={60} />
			</Card>
			<Card dashed height={40} width={90} x={560} y={60}>
				<NodeText height={40} text="Пунктир" width={90} x={560} y={60} />
			</Card>
			<Card height={40} thick width={90} x={666} y={60}>
				<NodeText height={40} text="Жирная" width={90} x={666} y={60} />
			</Card>
			{(Object.keys(TONES) as Tone[]).map((tone, index) => (
				<Card height={32} key={tone} tone={tone} width={112} x={index * 128} y={118}>
					<NodeText height={32} text={tone} width={112} x={index * 128} y={118} />
				</Card>
			))}
		</Row>
	);
};

const Edges = () => (
	<Row name="Линии и подписи" y={184}>
		<Edge
			points={[
				[0, 210],
				[120, 210],
			]}
		/>
		<Edge
			end="filled"
			points={[
				[150, 210],
				[270, 210],
			]}
		/>
		<Edge
			end="cross"
			points={[
				[300, 210],
				[420, 210],
			]}
		/>
		<Edge
			end="circle"
			points={[
				[450, 210],
				[570, 210],
			]}
			start="circle"
		/>
		<Edge
			dashed
			points={[
				[600, 210],
				[756, 210],
			]}
		/>
		<Edge
			end="filled"
			points={[
				[600, 196],
				[756, 196],
			]}
			strong
		/>
		<Edge
			points={[
				[0, 236],
				[0, 276],
				[180, 276],
				[180, 296],
			]}
			thick
		/>
		<Label height={22} lines={["да"]} width={36} x={72} y={265} />
		<Edge
			points={[
				[240, 240],
				[420, 240],
				[420, 296],
			]}
			tone="green"
		/>
		<Label height={22} lines={["готово"]} width={70} x={290} y={229} />
		<Edge
			end="filled"
			points={[
				[480, 240],
				[640, 296],
			]}
			tone="red"
		/>
		<Label height={38} lines={["две строки", "подписи"]} width={92} x={600} y={236} />
	</Row>
);

const Groups = () => (
	<Row name="Группы, заметка, заголовок" y={330}>
		<Group height={110} width={230} x={0} y={346}>
			<TextLines
				anchor="start"
				className="gx-text-group"
				lineHeight={LINE_HEIGHT.label}
				lines={["Подграф"]}
				x={12}
				y={362}
			/>
			<Card height={40} width={96} x={24} y={388}>
				<NodeText height={40} text="Узел" width={96} x={24} y={388} />
			</Card>
		</Group>
		<Group frame height={110} width={230} x={250} y={346}>
			<Label anchor="start" height={18} keyword lines={["loop"]} width={48} x={256} y={352} />
			<TextLines
				anchor="start"
				className="gx-text-label"
				lineHeight={LINE_HEIGHT.label}
				lines={["каждый час"]}
				x={312}
				y={361}
			/>
		</Group>
		<Group height={50} tone="blue" width={120} x={500} y={346}>
			<TextLines
				anchor="start"
				className="gx-text-group"
				lineHeight={LINE_HEIGHT.label}
				lines={["Тон"]}
				x={512}
				y={362}
			/>
		</Group>
		<Note about="left" height={44} lines={["Заметка", "в две строки"]} width={120} x={636} y={346} />
		<Label danger height={16} lines={["Сегодня"]} width={64} x={500} y={410} />
		<Card height={28} shape="question" width={110} x={0} y={474}>
			<TextLines className="gx-text-label" lineHeight={LINE_HEIGHT.label} lines={["Оплачено?"]} x={55} y={488} />
		</Card>
		<Title text="Заголовок диаграммы" x={250} y={488} />
	</Row>
);

const Sheet = () => (
	<svg
		className={DIAGRAM_CLASS}
		role="img"
		style={{ width: WIDTH }}
		viewBox={`-2 0 ${WIDTH + 4} 510`}
		xmlns="http://www.w3.org/2000/svg"
	>
		<style>{KIT_STYLE}</style>
		<Cards />
		<Edges />
		<Groups />
	</svg>
);

const html = (style: CSSProperties): CSSProperties => ({ fontSize: 12, lineHeight: "16px", ...style });

// Salt draws its flow in HTML: the same values reach it as `--gx-diagram-*` on its root.
const HtmlFlow = () => (
	<div className="flex items-center gap-4" style={DIAGRAM_CSS_VARS}>
		<div
			style={html({
				padding: "8px 12px",
				fontSize: 14,
				background: "var(--gx-diagram-node-fill)",
				border: "1px solid var(--gx-diagram-node-border)",
				borderRadius: "var(--gx-diagram-node-radius)",
				color: "var(--gx-diagram-node-text)",
			})}
		>
			Шаг в HTML
		</div>
		<div style={{ width: 48, borderTop: "var(--gx-diagram-edge-width) solid var(--gx-diagram-edge-line)" }} />
		<div
			style={html({
				padding: "var(--gx-diagram-label-padding-y) var(--gx-diagram-label-padding-x)",
				background: "var(--gx-diagram-label-fill)",
				borderRadius: "var(--gx-diagram-label-radius)",
				color: "var(--gx-diagram-node-text)",
			})}
		>
			подпись
		</div>
		<div
			style={html({
				padding: "6px 10px",
				background: "var(--gx-diagram-note-fill)",
				borderRadius: "var(--gx-diagram-note-radius)",
				color: "var(--gx-diagram-node-text)",
			})}
		>
			заметка
		</div>
	</div>
);

const Kit = () => (
	<div className="flex flex-col gap-6 bg-primary-bg p-6">
		<Sheet />
		<HtmlFlow />
	</div>
);

const meta = {
	title: "core/extensions/markdown/elements/diagrams/diagrams/kit/DiagramKit",
	component: Kit,
	parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Kit>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Light: Story = { name: "Светлая", globals: { theme: "light" } };

export const Dark: Story = { name: "Тёмная", globals: { theme: "dark" } };
