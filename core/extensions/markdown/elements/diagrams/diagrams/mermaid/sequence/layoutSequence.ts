import { labelSize } from "../../kit/Label";
import type { MeasureText } from "../../kit/measureText";
import { type NoteSide, noteSize } from "../../kit/Note";
import {
	BOLD_WEIGHT,
	type DiagramFont,
	FONTS as KIT_FONTS,
	LINE_HEIGHT,
	NODE,
	TITLE_BAND,
	type Tone,
	WRAP_WIDTH,
} from "../../kit/tokens";
import toneOf from "../../kit/tone";
import type { SequenceActor, SequenceHead, SequenceLine, SequenceModel } from "./getSequenceModel";

export const FONTS = {
	name: KIT_FONTS.node,
	title: KIT_FONTS.title,
	keyword: KIT_FONTS.group,
	label: KIT_FONTS.label,
	number: { size: 10, weight: BOLD_WEIGHT },
} satisfies Record<string, DiagramFont>;

export const CARD_HEIGHT = LINE_HEIGHT.node + 2 * NODE.padding.y;
export const ACTIVATION_WIDTH = 10;
export const NUMBER_RADIUS = 8;
export const MIRROR_AFTER_MESSAGES = 10;
export const FRAME_CHIP_INSET = 6;

const PADDING = 16;
const BOX_PADDING = 10;
const CARD_MIN_WIDTH = 96;
const HEADER_HEIGHT = 40;
const MIN_SPAN = 150;
const SPAN_GAP = 24;
const MESSAGE_LABEL_SPACE = 36;
const SELF_LOOP_WIDTH = 34;
const SELF_LOOP_HEIGHT = 22;
const SELF_LABEL_SPACE = 50;
const NOTE_SIDE_GAP = 12;
const NOTE_OVER_OVERHANG = 30;
const ROW_GAP = 12;
const FRAME_PADDING = 16;
const RECT_MARGIN = 8;
const FRAME_NEST = 8;
const ACTIVATION_SHIFT = 5;

export interface SequenceCard {
	id: string;
	kind: SequenceActor["kind"];
	name: string;
	x: number;
	y: number;
	width: number;
}

export interface SequenceMessageLayout {
	from: string;
	to: string;
	x1: number;
	x2: number;
	y: number;
	line: SequenceLine;
	head: SequenceHead;
	bothEnds: boolean;
	/** The loop of a message to oneself turns at this x and comes back one loop lower. */
	loopX?: number;
	lines: string[];
	label: { x: number; y: number; width: number; height: number; anchor: "middle" | "start" };
	number?: { value: number; x: number; y: number };
}

/** What an area holds, to fade with it: the actors of its messages and notes, and its messages by their index. */
export interface SequenceHolds {
	actors: string[];
	steps: number[];
}

export interface SequenceFrame {
	holds: SequenceHolds;
	x: number;
	y: number;
	width: number;
	height: number;
	keyword: string;
	keywordWidth: number;
	keywordHeight: number;
	label: string;
	branches: { y: number; keyword: string; keywordWidth: number; keywordHeight: number; label: string }[];
}

export interface SequenceLayout {
	width: number;
	height: number;
	/** Every x below is shifted right by it, so that what sticks out left of the first actor stays inside. */
	shiftX: number;
	title?: { text: string; y: number };
	boxes: { x: number; y: number; width: number; height: number; name: string; nameY: number; tone?: Tone }[];
	/** An area `rect` highlights: toned by its colour, a grey or pale one is the plain area of the kit. */
	rects: { x: number; y: number; width: number; height: number; tone?: Tone; holds: SequenceHolds }[];
	/** A destroyed actor's lifeline ends in a cross where it is destroyed. */
	lifelines: { actor: string; x: number; y1: number; y2: number; destroyed: boolean }[];
	cards: SequenceCard[];
	activations: { actor: string; x: number; y: number; height: number }[];
	frames: SequenceFrame[];
	notes: {
		actors: string[];
		x: number;
		y: number;
		width: number;
		height: number;
		lines: string[];
		about: NoteSide;
	}[];
	messages: SequenceMessageLayout[];
}

interface Box {
	left: number;
	right: number;
	top: number;
	bottom: number;
}

interface Bounds {
	left: number;
	right: number;
}

const wrapText = (text: string, measure: (text: string) => number) =>
	text.split(/<br\s*\/?>/i).flatMap((paragraph) => {
		const lines: string[] = [];
		let line = "";
		for (const word of paragraph.split(/\s+/).filter(Boolean)) {
			const candidate = line ? `${line} ${word}` : word;
			if (line && measure(candidate) > WRAP_WIDTH.label) {
				lines.push(line);
				line = word;
			} else line = candidate;
		}
		lines.push(line);
		return lines;
	});

// Every span between two actors grows to what is written across it, the shortest spans first; a long span takes
// what it still lacks evenly from each gap inside it.
const placeColumns = (
	model: SequenceModel,
	cardWidths: number[],
	index: Map<string, number>,
	text: (text: string) => string[],
	measureText: MeasureText,
) => {
	const count = model.actors.length;
	const gaps = cardWidths.map((width, i) => (i ? Math.max(MIN_SPAN, (cardWidths[i - 1] + width) / 2 + SPAN_GAP) : 0));
	const needs: [number, number, number][] = [];
	const need = (a: number, b: number, width: number) => {
		if (a >= 0 && b < count && a < b) needs.push([a, b, width]);
	};
	for (const row of model.rows) {
		if (row.kind === "message") {
			const from = index.get(row.from);
			const to = index.get(row.to);
			const { width } = labelSize(text(row.text), measureText);
			if (from === to) need(from, from + 1, width + SELF_LABEL_SPACE);
			else need(Math.min(from, to), Math.max(from, to), width + MESSAGE_LABEL_SPACE);
		} else if (row.kind === "note") {
			const width = noteSize(text(row.text), measureText).width + 2 * NOTE_SIDE_GAP;
			const at = index.get(row.actors[0]);
			if (row.placement === "right") need(at, at + 1, width);
			if (row.placement === "left") need(at - 1, at, width);
		}
	}
	needs.sort((x, y) => x[1] - x[0] - (y[1] - y[0]));
	for (const [a, b, width] of needs) {
		let span = 0;
		for (let i = a + 1; i <= b; i++) span += gaps[i];
		if (span >= width) continue;
		const add = (width - span) / (b - a);
		for (let i = a + 1; i <= b; i++) gaps[i] += add;
	}
	const centers: number[] = [];
	let x = 0;
	gaps.forEach((gap, i) => {
		x += gap;
		centers.push(i ? x : cardWidths[0] / 2);
		if (!i) x = cardWidths[0] / 2;
	});
	return centers;
};

const layoutSequence = (model: SequenceModel, measureText: MeasureText): SequenceLayout => {
	const measure = (text: string) => measureText(text, FONTS.label);
	const chip = (keyword: string) => labelSize([keyword], measureText, FONTS.keyword);
	const wrapped = new Map<string, string[]>();
	const text = (value: string) => {
		if (!wrapped.has(value)) wrapped.set(value, wrapText(value, measure));
		return wrapped.get(value);
	};

	const index = new Map(model.actors.map((actor, i) => [actor.id, i]));
	const cardWidths = model.actors.map((actor) =>
		Math.max(CARD_MIN_WIDTH, measureText(actor.name, FONTS.name) + 2 * NODE.padding.x),
	);
	const centers = placeColumns(model, cardWidths, index, text, measureText);
	const centerOf = (id: string) => centers[index.get(id)];

	const bounds: Bounds = { left: 0, right: 0 };
	const extend = (left: number, right: number) => {
		bounds.left = Math.min(bounds.left, left);
		bounds.right = Math.max(bounds.right, right);
	};

	const titleY = model.title ? PADDING + TITLE_BAND.diagram / 2 : undefined;
	const boxTop = PADDING + (model.title ? TITLE_BAND.diagram : 0);
	const cardTop = boxTop + (model.boxes.length ? TITLE_BAND.group : 0);
	const flowTop = cardTop + HEADER_HEIGHT;
	let cursor = flowTop;

	const cards: SequenceCard[] = [];
	const lifelineTop = new Map<string, number>();
	const card = (actor: SequenceActor, y: number) => {
		const width = cardWidths[index.get(actor.id)];
		const x = centerOf(actor.id);
		cards.push({ id: actor.id, kind: actor.kind, name: actor.name, x, y, width });
		extend(x - width / 2, x + width / 2);
	};
	for (const actor of model.actors) {
		if (actor.createdAt !== undefined) continue;
		card(actor, cardTop);
		lifelineTop.set(actor.id, cardTop + (actor.kind === "actor" ? HEADER_HEIGHT : CARD_HEIGHT));
	}

	const activations: SequenceLayout["activations"] = [];
	const open = new Map<string, number[]>(model.actors.map((actor) => [actor.id, []]));
	const depth = (id: string) => open.get(id).length;
	const activationEdge = (id: string, side: 1 | -1, extra = 0) => {
		const level = depth(id) + extra;
		if (!level) return centerOf(id);
		return centerOf(id) + (level - 1) * ACTIVATION_SHIFT + (side * ACTIVATION_WIDTH) / 2;
	};
	const closeActivation = (id: string, y: number) => {
		const start = open.get(id).pop();
		if (start === undefined) return;
		const level = depth(id);
		activations.push({
			actor: id,
			x: centerOf(id) - ACTIVATION_WIDTH / 2 + level * ACTIVATION_SHIFT,
			y: start,
			height: Math.max(y - start, LINE_HEIGHT.label),
		});
	};

	interface OpenFrame {
		frame: SequenceFrame;
		left: number;
		right: number;
	}
	const frames: SequenceFrame[] = [];
	const openFrames: OpenFrame[] = [];
	const rects: SequenceLayout["rects"] = [];
	// What a highlighted area holds: drawn rows, which it pads like a frame, and frames, which it fills edge to edge.
	interface OpenRect {
		color?: string;
		holds: SequenceHolds;
		/** Frames open around the area: what is drawn deeper belongs to a frame, and the frame is what the area holds. */
		depth: number;
		content: Box;
		frames: Box;
	}
	const openRects: OpenRect[] = [];
	const emptyBox = (): Box => ({ left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity });
	const grow = (box: Box, left: number, right: number, top: number, bottom: number) => {
		box.left = Math.min(box.left, left);
		box.right = Math.max(box.right, right);
		box.top = Math.min(box.top, top);
		box.bottom = Math.max(box.bottom, bottom);
	};
	// Every area open round a message or a note holds it.
	const hold = (actors: readonly string[], step?: number) => {
		for (const holds of [...openFrames.map((open) => open.frame.holds), ...openRects.map((rect) => rect.holds)]) {
			for (const actor of actors) if (!holds.actors.includes(actor)) holds.actors.push(actor);
			if (step !== undefined) holds.steps.push(step);
		}
	};
	const touch = (left: number, right: number, top: number, bottom: number) => {
		for (const frame of openFrames) {
			frame.left = Math.min(frame.left, left);
			frame.right = Math.max(frame.right, right);
		}
		for (const rect of openRects)
			if (rect.depth === openFrames.length) grow(rect.content, left, right, top, bottom);
		extend(left, right);
	};

	const notes: SequenceLayout["notes"] = [];
	const messages: SequenceMessageLayout[] = [];
	const lifelineBottom = new Map<string, number>();
	let messageCount = 0;

	model.rows.forEach((row, rowIndex) => {
		switch (row.kind) {
			case "message": {
				messageCount++;
				const lines = text(row.text);
				const { width: labelWidth, height: labelHeight } = labelSize(lines, measureText);
				const y = cursor + ROW_GAP + labelHeight + 4;
				const created = model.actors.find((actor) => actor.createdAt === rowIndex && actor.id === row.to);
				if (created) {
					card(created, y - CARD_HEIGHT / 2);
					lifelineTop.set(created.id, y + CARD_HEIGHT / 2);
				}
				const labelY = y - 4 - labelHeight;
				hold([row.from, row.to], messages.length);
				if (row.from === row.to) {
					const x = activationEdge(row.from, 1);
					const loopX = x + SELF_LOOP_WIDTH;
					messages.push({
						...row,
						x1: x,
						x2: x,
						y,
						loopX,
						lines,
						label: { x: x + 4, y: labelY, width: labelWidth, height: labelHeight, anchor: "start" },
						number: row.number === undefined ? undefined : { value: row.number, x, y },
					});
					touch(x - NUMBER_RADIUS, Math.max(loopX, x + 4 + labelWidth), labelY, y + SELF_LOOP_HEIGHT);
					cursor = y + SELF_LOOP_HEIGHT;
				} else {
					const direction = centerOf(row.to) > centerOf(row.from) ? 1 : -1;
					const x1 = activationEdge(row.from, direction === 1 ? 1 : -1);
					const x2 = created
						? centerOf(row.to) - (direction * cardWidths[index.get(row.to)]) / 2
						: activationEdge(row.to, direction === 1 ? -1 : 1, row.activatesReceiver ? 1 : 0);
					const middle = (x1 + x2) / 2;
					messages.push({
						...row,
						x1,
						x2,
						y,
						lines,
						label: { x: middle, y: labelY, width: labelWidth, height: labelHeight, anchor: "middle" },
						number: row.number === undefined ? undefined : { value: row.number, x: x1, y },
					});
					touch(
						Math.min(x1, x2, middle - labelWidth / 2) - NUMBER_RADIUS,
						Math.max(x1, x2, middle + labelWidth / 2) + NUMBER_RADIUS,
						labelY,
						y + NUMBER_RADIUS,
					);
					cursor = y;
				}
				const destroyed = model.actors.find((actor) => actor.destroyedAt === rowIndex);
				if (destroyed) {
					lifelineBottom.set(destroyed.id, y);
					while (depth(destroyed.id)) closeActivation(destroyed.id, y);
				}
				return;
			}
			case "note": {
				const lines = text(row.text);
				const { width: textWidth, height } = noteSize(lines, measureText);
				const xs = row.actors.map(centerOf);
				let left: number;
				let right: number;
				if (row.placement === "over") {
					const overhang = xs.length > 1 ? NOTE_OVER_OVERHANG : textWidth / 2;
					left = Math.min(...xs) - overhang;
					right = Math.max(...xs) + overhang;
					if (right - left < textWidth) {
						const middle = (left + right) / 2;
						left = middle - textWidth / 2;
						right = middle + textWidth / 2;
					}
				} else if (row.placement === "right") {
					left = activationEdge(row.actors[0], 1) + NOTE_SIDE_GAP;
					right = left + textWidth;
				} else {
					right = activationEdge(row.actors[0], -1) - NOTE_SIDE_GAP;
					left = right - textWidth;
				}
				const y = cursor + ROW_GAP;
				const about: NoteSide = row.placement === "left" ? "right" : "left";
				hold(row.actors);
				notes.push({ actors: row.actors, x: left, y, width: right - left, height, lines, about });
				touch(left, right, y, y + height);
				cursor = y + height;
				return;
			}
			case "blockStart": {
				const y = cursor + ROW_GAP;
				const keyword = chip(row.block);
				const frame: SequenceFrame = {
					holds: { actors: [], steps: [] },
					x: 0,
					y,
					width: 0,
					height: 0,
					keyword: row.block,
					keywordWidth: keyword.width,
					keywordHeight: keyword.height,
					label: row.label,
					branches: [],
				};
				openFrames.push({ frame, left: Infinity, right: -Infinity });
				cursor = y + 2 * FRAME_CHIP_INSET + keyword.height;
				return;
			}
			case "blockBranch": {
				const open = openFrames[openFrames.length - 1];
				if (!open) return;
				const y = cursor + ROW_GAP;
				const keyword = chip(row.keyword);
				open.frame.branches.push({
					y,
					keyword: row.keyword,
					keywordWidth: keyword.width,
					keywordHeight: keyword.height,
					label: row.label,
				});
				cursor = y + 2 * FRAME_CHIP_INSET + keyword.height;
				return;
			}
			case "blockEnd": {
				const open = openFrames.pop();
				if (!open) return;
				const hasContent = Number.isFinite(open.left);
				const left = (hasContent ? open.left : centers[0]) - FRAME_PADDING;
				const right = (hasContent ? open.right : centers[centers.length - 1]) + FRAME_PADDING;
				const width = Math.max(right - left, open.frame.keywordWidth + 2 * FRAME_PADDING);
				const bottom = cursor + ROW_GAP;
				Object.assign(open.frame, { x: left, width, height: bottom - open.frame.y });
				frames.push(open.frame);
				for (const frame of openFrames) {
					frame.left = Math.min(frame.left, left - FRAME_NEST);
					frame.right = Math.max(frame.right, left + width + FRAME_NEST);
				}
				extend(left, left + width);
				for (const rect of openRects)
					if (rect.depth === openFrames.length) grow(rect.frames, left, left + width, open.frame.y, bottom);
				cursor = bottom;
				return;
			}
			case "rectStart":
				openRects.push({
					color: row.color,
					holds: { actors: [], steps: [] },
					depth: openFrames.length,
					content: emptyBox(),
					frames: emptyBox(),
				});
				return;
			case "rectEnd": {
				const rect = openRects.pop();
				if (!rect) return;
				const box = emptyBox();
				const { content, frames: framed } = rect;
				if (Number.isFinite(content.left))
					grow(
						box,
						content.left - FRAME_PADDING,
						content.right + FRAME_PADDING,
						content.top - RECT_MARGIN,
						content.bottom + RECT_MARGIN,
					);
				if (Number.isFinite(framed.left)) grow(box, framed.left, framed.right, framed.top, framed.bottom);
				for (const outer of openRects)
					if (outer.depth === openFrames.length)
						grow(outer.content, box.left, box.right, box.top, box.bottom);
				if (!Number.isFinite(box.left)) return;
				cursor = Math.max(cursor, box.bottom);
				if (rect.color)
					rects.push({
						x: box.left,
						y: box.top,
						width: box.right - box.left,
						height: box.bottom - box.top,
						tone: toneOf(rect.color) ?? undefined,
						holds: rect.holds,
					});
				return;
			}
			case "activate":
				if (row.actor !== undefined && open.has(row.actor))
					open.get(row.actor).push(cursor === flowTop ? (lifelineTop.get(row.actor) ?? cursor) : cursor);
				return;
			case "deactivate":
				if (row.actor !== undefined && open.has(row.actor)) closeActivation(row.actor, cursor);
		}
	});

	const chartBottom = cursor + ROW_GAP;
	for (const actor of model.actors) while (depth(actor.id)) closeActivation(actor.id, chartBottom);
	// A nested activation closes first, but stands over the one it is nested in: messages end on it. It is further right.
	activations.sort((a, b) => a.x - b.x);

	const mirror = model.mirrorActors && messageCount > MIRROR_AFTER_MESSAGES;
	const bottomCardTop = chartBottom + ROW_GAP;
	if (mirror)
		for (const actor of model.actors) {
			if (actor.destroyedAt !== undefined) continue;
			card(actor, bottomCardTop);
		}

	const lifelines = model.actors
		.filter((actor) => lifelineTop.has(actor.id))
		.map((actor) => ({
			actor: actor.id,
			x: centerOf(actor.id),
			y1: lifelineTop.get(actor.id),
			y2: lifelineBottom.get(actor.id) ?? (mirror ? bottomCardTop : chartBottom),
			destroyed: lifelineBottom.has(actor.id),
		}));

	const contentBottom = mirror ? bottomCardTop + HEADER_HEIGHT : chartBottom;
	const boxes = model.boxes.flatMap((box, boxIndex) => {
		const members = model.actors.filter((actor) => actor.box === boxIndex);
		if (!members.length) return [];
		const left = Math.min(...members.map((actor) => centerOf(actor.id) - cardWidths[index.get(actor.id)] / 2));
		const right = Math.max(...members.map((actor) => centerOf(actor.id) + cardWidths[index.get(actor.id)] / 2));
		const x = left - BOX_PADDING;
		const width = right - left + 2 * BOX_PADDING;
		extend(x, x + width);
		return [
			{
				x,
				y: boxTop,
				width,
				height: contentBottom + BOX_PADDING - boxTop,
				name: box.name,
				nameY: boxTop + TITLE_BAND.group / 2,
				tone: toneOf(box.color) ?? undefined,
			},
		];
	});

	const titleRight = model.title ? measureText(model.title, FONTS.title) : 0;
	extend(bounds.left, bounds.left + titleRight);
	const shiftX = PADDING - bounds.left;
	const height = contentBottom + (boxes.length ? BOX_PADDING : 0) + PADDING;
	return {
		width: Math.ceil(bounds.right - bounds.left + 2 * PADDING),
		height: Math.ceil(height),
		shiftX,
		title: model.title ? { text: model.title, y: titleY } : undefined,
		boxes,
		rects,
		lifelines,
		cards,
		activations,
		frames,
		notes,
		messages,
	};
};

export default layoutSequence;
