import type { CSSProperties } from "react";
import { HEAD_SIZE } from "./geometry";
import {
	DIAGRAM_FONT_FAMILY,
	type DiagramFont,
	EDGE,
	FONTS,
	LABEL,
	LINE_HEIGHT,
	MUTED_TEXT,
	NODE,
	NOTE,
	QUESTION,
	TITLE_BAND,
	WRAP_WIDTH,
} from "./tokens";

const text = ({ size, weight }: DiagramFont, lineHeight: number) => ({
	size,
	weight: String(weight),
	"line-height": lineHeight,
});

const SHARED_WITH_HTML = {
	font: { family: DIAGRAM_FONT_FAMILY },
	node: { fill: NODE.fill, border: NODE.border, text: NODE.text, radius: NODE.radius, padding: NODE.padding },
	question: { padding: QUESTION.padding },
	note: NOTE,
	edge: { line: EDGE.line, width: EDGE.width, arc: EDGE.arc },
	head: HEAD_SIZE,
	label: LABEL,
	"muted-text": MUTED_TEXT,
	wrap: WRAP_WIDTH,
	"title-band": TITLE_BAND.diagram,
	text: {
		title: text(FONTS.title, LINE_HEIGHT.node),
		node: text(FONTS.node, LINE_HEIGHT.node),
		label: text(FONTS.label, LINE_HEIGHT.label),
		group: text(FONTS.group, LINE_HEIGHT.label),
	},
};

type Token = string | number | { [key: string]: Token };

const flatten = (name: string, token: Token): [string, string][] => {
	if (typeof token === "object")
		return Object.entries(token).flatMap(([key, value]) => flatten(`${name}-${key}`, value));
	return [[name, typeof token === "number" ? `${token}px` : token]];
};

// The kit's values for diagrams laid out in HTML, Salt's flow; set on the diagram's root, they resolve against its theme.
export const DIAGRAM_CSS_VARS = Object.fromEntries(flatten("--gx-diagram", SHARED_WITH_HTML)) as CSSProperties;
