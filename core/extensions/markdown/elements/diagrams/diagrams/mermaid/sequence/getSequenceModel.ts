import { decodeEntities } from "../native/entities";
import type { NativeDiagramSource } from "../native/NativeDiagram";

export type SequenceLine = "solid" | "dotted";
export type SequenceHead = "filled" | "chevron" | "cross" | "none";
export type SequenceBlockKind = "loop" | "alt" | "opt" | "par" | "critical" | "break";

export interface SequenceActor {
	id: string;
	name: string;
	kind: "participant" | "actor" | "database";
	/** Index in `boxes`. */
	box?: number;
	/** Index in `rows` of the message that creates the actor. */
	createdAt?: number;
	/** Index in `rows` of the message that destroys it. */
	destroyedAt?: number;
}

export interface SequenceBox {
	name: string;
	/** A colour from the code, checked by mermaid; none for a plain box. */
	color?: string;
}

export type SequenceRow =
	| {
			kind: "message";
			from: string;
			to: string;
			text: string;
			line: SequenceLine;
			head: SequenceHead;
			bothEnds: boolean;
			number?: number;
			/** `+` on the arrow: the receiver's activation starts on it. */
			activatesReceiver: boolean;
	  }
	| { kind: "note"; actors: string[]; placement: "left" | "right" | "over"; text: string }
	| { kind: "blockStart"; block: SequenceBlockKind; label: string }
	| { kind: "blockBranch"; keyword: string; label: string }
	| { kind: "blockEnd" }
	| { kind: "rectStart"; color?: string }
	| { kind: "rectEnd" }
	| { kind: "activate"; actor: string }
	| { kind: "deactivate"; actor: string };

export interface SequenceModel {
	title?: string;
	actors: SequenceActor[];
	boxes: SequenceBox[];
	rows: SequenceRow[];
	mirrorActors: boolean;
}

interface MermaidBox {
	name?: string;
	fill?: string;
}

interface MermaidActor {
	description: string;
	type: string;
	box?: MermaidBox;
	links?: Record<string, unknown>;
	properties?: Record<string, unknown>;
}

interface MermaidMessage {
	type?: number;
	from?: string;
	to?: string;
	message: string | { start?: number; step?: number; visible: boolean };
	activate?: boolean;
	placement?: number;
}

interface SequenceDb {
	getActorKeys: () => string[];
	getActors: () => Map<string, MermaidActor>;
	getBoxes: () => MermaidBox[];
	getMessages: () => MermaidMessage[];
	getCreatedActors: () => Map<string, number>;
	getDestroyedActors: () => Map<string, number>;
	getDiagramTitle: () => string;
	getConfig: () => { mirrorActors?: boolean; showSequenceNumbers?: boolean } | undefined;
}

// Mermaid's LINETYPE codes (sequenceDb.d.ts).
const ARROWS: Record<number, { line: SequenceLine; head: SequenceHead; bothEnds?: boolean }> = {
	0: { line: "solid", head: "filled" },
	1: { line: "dotted", head: "filled" },
	3: { line: "solid", head: "cross" },
	4: { line: "dotted", head: "cross" },
	5: { line: "solid", head: "none" },
	6: { line: "dotted", head: "none" },
	24: { line: "solid", head: "chevron" },
	25: { line: "dotted", head: "chevron" },
	33: { line: "solid", head: "filled", bothEnds: true },
	34: { line: "dotted", head: "filled", bothEnds: true },
};
const NOTE = 2;
const BLOCK_STARTS: Record<number, SequenceBlockKind> = {
	10: "loop",
	12: "alt",
	15: "opt",
	19: "par",
	27: "critical",
	30: "break",
};
const BLOCK_BRANCHES: Record<number, string> = { 13: "else", 20: "and", 28: "option" };
const BLOCK_ENDS = new Set([11, 14, 16, 21, 29, 31]);
const RECT_START = 22;
const RECT_END = 23;
const ACTIVE_START = 17;
const ACTIVE_END = 18;
const AUTONUMBER = 26;
const PAR_OVER_START = 32;
const PLACEMENTS = ["left", "right", "over"] as const;

const DRAWN_KINDS = new Set(["participant", "actor", "database"]);
const MATH = /\$\$/;

const textOf = (message: MermaidMessage["message"]) => decodeEntities(typeof message === "string" ? message : "");

const hasEntries = (record?: Record<string, unknown>) => !!record && Object.keys(record).length > 0;

// Participant shapes, actor menus, formulas and overlapping par stay with Mermaid.
const isDrawnByMermaid = (db: SequenceDb, text: string) =>
	MATH.test(text) ||
	[...db.getActors().values()].some(
		(actor) => !DRAWN_KINDS.has(actor.type) || hasEntries(actor.links) || hasEntries(actor.properties),
	) ||
	db.getMessages().some((message) => message.type === PAR_OVER_START);

// `rect` keeps the rest of its line unchecked, unlike `box`.
const toColor = (value: string) => {
	const color = value.trim();
	return color && typeof CSS !== "undefined" && CSS.supports?.("color", color) ? color : undefined;
};

// Numbers run as in mermaid's renderer: every arrow counts, shown or not, from 1 by 1 until `autonumber` resets them.
const toRows = (messages: MermaidMessage[], showNumbers: boolean) => {
	const rows: SequenceRow[] = [];
	let next = 1;
	let step = 1;
	let visible = showNumbers;
	messages.forEach((message, index) => {
		const type = message.type;
		const arrow = ARROWS[type];
		if (arrow) {
			const following = messages[index + 1];
			rows.push({
				kind: "message",
				from: message.from,
				to: message.to,
				text: textOf(message.message),
				line: arrow.line,
				head: arrow.head,
				bothEnds: !!arrow.bothEnds,
				number: visible ? next : undefined,
				activatesReceiver:
					!!message.activate && following?.type === ACTIVE_START && following.from === message.to,
			});
			next += step;
			return;
		}
		if (type === AUTONUMBER && typeof message.message === "object") {
			next = message.message.start || next;
			step = message.message.step || step;
			visible = showNumbers || message.message.visible;
			return;
		}
		if (type === NOTE) {
			const actors = message.from === message.to ? [message.from] : [message.from, message.to];
			rows.push({
				kind: "note",
				actors,
				placement: PLACEMENTS[message.placement] ?? "over",
				text: textOf(message.message),
			});
			return;
		}
		if (BLOCK_STARTS[type])
			rows.push({ kind: "blockStart", block: BLOCK_STARTS[type], label: textOf(message.message) });
		else if (BLOCK_BRANCHES[type])
			rows.push({ kind: "blockBranch", keyword: BLOCK_BRANCHES[type], label: textOf(message.message) });
		else if (BLOCK_ENDS.has(type)) rows.push({ kind: "blockEnd" });
		else if (type === RECT_START) rows.push({ kind: "rectStart", color: toColor(textOf(message.message)) });
		else if (type === RECT_END) rows.push({ kind: "rectEnd" });
		else if (type === ACTIVE_START) rows.push({ kind: "activate", actor: message.from });
		else if (type === ACTIVE_END) rows.push({ kind: "deactivate", actor: message.from });
	});
	return rows;
};

// `create` and `destroy` point at the record after them, which may be a note or a block; the arrow is the first
// one with the actor from there on.
const rowOfArrow = (messages: MermaidMessage[], rowOfMessage: number[], actor: string, from?: number) => {
	if (from === undefined) return undefined;
	for (let index = from; index < messages.length; index++) {
		const message = messages[index];
		if (ARROWS[message.type] && (message.from === actor || message.to === actor)) return rowOfMessage[index];
	}
	return undefined;
};

// The row each mermaid record becomes, for the records that become one.
const mapRows = (messages: MermaidMessage[]) => {
	const rowOfMessage: number[] = [];
	let row = 0;
	for (const message of messages) {
		rowOfMessage.push(row);
		if (message.type !== AUTONUMBER) row++;
	}
	return rowOfMessage;
};

export const readSequenceModel = ({ diagram, text }: NativeDiagramSource): SequenceModel | null => {
	const db = diagram.db as unknown as SequenceDb;
	if (isDrawnByMermaid(db, text)) return null;

	const config = db.getConfig() ?? {};
	const mermaidActors = db.getActors();
	const messages = db.getMessages();
	const rowOfMessage = mapRows(messages);

	const keys = db.getActorKeys();
	const usedBoxes = db.getBoxes().filter((box) => keys.some((key) => mermaidActors.get(key).box === box));
	const created = db.getCreatedActors();
	const destroyed = db.getDestroyedActors();

	return {
		title: decodeEntities(db.getDiagramTitle() ?? "") || undefined,
		actors: keys.map((id) => {
			const actor = mermaidActors.get(id);
			const box = usedBoxes.indexOf(actor.box);
			return {
				id,
				name: decodeEntities(actor.description ?? id),
				kind: actor.type === "actor" || actor.type === "database" ? actor.type : "participant",
				box: box === -1 ? undefined : box,
				createdAt: rowOfArrow(messages, rowOfMessage, id, created.get(id)),
				destroyedAt: rowOfArrow(messages, rowOfMessage, id, destroyed.get(id)),
			};
		}),
		boxes: usedBoxes.map((box) => ({
			name: decodeEntities(box.name ?? ""),
			color: box.fill && box.fill !== "transparent" ? box.fill : undefined,
		})),
		rows: toRows(messages, !!config.showSequenceNumbers),
		mirrorActors: config.mirrorActors !== false,
	};
};
