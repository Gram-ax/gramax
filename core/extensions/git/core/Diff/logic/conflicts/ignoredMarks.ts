import type { JSONContent } from "@tiptap/core";
import type { Mark, Node, Schema } from "prosemirror-model";
import { Transform } from "prosemirror-transform";

/** One stretch of a textblock under a mark, with the text around it to find it again after an edit. */
interface Piece {
	mark: Mark;
	text: string;
	before: string;
	after: string;
	block: number;
}

interface Textblock {
	pos: number;
	node: Node;
	text: string;
}

interface PositionedNode {
	pos: number;
	node: Node;
}

const keyOf = (mark: Mark) => JSON.stringify(mark.toJSON());
const commentOf = (node: Node): { id: string } | undefined => (node.attrs.comment?.id ? node.attrs.comment : undefined);

const toDoc = (blocks: JSONContent[], schema: Schema) => schema.nodeFromJSON({ content: blocks, type: "doc" });

const childrenOf = ({ pos, node }: PositionedNode): PositionedNode[] => {
	const children: PositionedNode[] = [];
	node.forEach((child, offset) => children.push({ node: child, pos: pos + 1 + offset }));
	return children;
};

/** Pair only children of the same surviving parent, using unchanged siblings to find moved nodes. */
const correspondingNodes = (source: Node, target: Node): Map<number, PositionedNode> => {
	const pairs = new Map<number, PositionedNode>();
	const pair = (from: PositionedNode, to: PositionedNode) => {
		pairs.set(from.pos, to);
		const left = childrenOf(from);
		const right = childrenOf(to);
		const used = new Set<number>();
		const matched = new Map<number, number>();
		const match = (i: number, j: number) => {
			matched.set(i, j);
			used.add(j);
		};
		left.forEach(({ node }, i) => {
			if (right[i] && node.eq(right[i].node)) match(i, i);
		});
		left.forEach(({ node }, i) => {
			if (matched.has(i)) return;
			const candidates = right.flatMap((item, j) => (!used.has(j) && node.eq(item.node) ? [j] : []));
			if (candidates.length === 1) match(i, candidates[0]);
		});
		if (left.length === right.length) {
			left.forEach(({ node }, i) => {
				if (!matched.has(i) && !used.has(i) && node.type === right[i].node.type) match(i, i);
			});
		}
		matched.forEach((j, i) => pair(left[i], right[j]));
	};
	pair({ node: source, pos: -1 }, { node: target, pos: -1 });
	return pairs;
};

const nodeCommentsOf = (doc: Node) => {
	const comments: { comment: { id: string }; pos: number }[] = [];
	doc.descendants((node, pos) => {
		const comment = commentOf(node);
		if (comment) comments.push({ comment, pos });
	});
	return comments;
};

/** A leaf inline node takes one character, so an offset into this text is an offset into the textblock. */
const inlineText = (textblock: Node) => {
	let text = "";
	textblock.forEach((child) => {
		text += child.isText ? child.text : "￼".repeat(child.nodeSize);
	});
	return text;
};

const textblocksOf = (doc: Node): Textblock[] => {
	const textblocks: Textblock[] = [];
	doc.descendants((node, pos) => {
		if (!node.isTextblock) return true;
		textblocks.push({ node, pos: pos + 1, text: inlineText(node) });
		return false;
	});
	return textblocks;
};

const piecesOf = (doc: Node, types: readonly string[]): Piece[] => {
	const pieces: Piece[] = [];
	textblocksOf(doc).forEach(({ node, text, pos }) => {
		const open = new Map<string, { mark: Mark; from: number; to: number }>();
		const close = (key: string) => {
			const { mark, from, to } = open.get(key);
			pieces.push({
				after: text.slice(to),
				before: text.slice(0, from),
				block: pos - 1,
				mark,
				text: text.slice(from, to),
			});
			open.delete(key);
		};

		node.forEach((child, offset) => {
			const marks = child.marks.filter((mark) => types.includes(mark.type.name));
			const keys = new Set(marks.map(keyOf));
			for (const key of [...open.keys()]) if (!keys.has(key)) close(key);
			for (const mark of marks) {
				const key = keyOf(mark);
				const span = open.get(key) ?? { from: offset, mark, to: offset };
				span.to = offset + child.nodeSize;
				open.set(key, span);
			}
		});
		for (const key of [...open.keys()]) close(key);
	});
	return pieces;
};

const commonPrefix = (left: string, right: string) => {
	let length = 0;
	while (length < left.length && length < right.length && left[length] === right[length]) length++;
	return length;
};

const commonSuffix = (left: string, right: string) => {
	let length = 0;
	while (
		length < left.length &&
		length < right.length &&
		left[left.length - 1 - length] === right[right.length - 1 - length]
	)
		length++;
	return length;
};

/** The occurrence with the most of its old surroundings in the surviving textblock. */
const locate = (piece: Piece, text: string): number | null => {
	let best: { at: number; score: number; distance: number } | null = null;
	for (let at = text.indexOf(piece.text); at !== -1; at = text.indexOf(piece.text, at + 1)) {
		const score =
			commonSuffix(piece.before, text.slice(0, at)) +
			commonPrefix(piece.after, text.slice(at + piece.text.length));
		const distance = Math.abs(at - piece.before.length);
		if (!best || score > best.score || (score === best.score && distance < best.distance))
			best = { at, score, distance };
	}
	return best?.at ?? null;
};

/** A mark of the same type already there wins: two of them cannot share text, and that one belongs to the text. */
const addWhereFree = (tr: Transform, from: number, to: number, mark: Mark) => {
	const free: [number, number][] = [];
	tr.doc.nodesBetween(from, to, (node, pos) => {
		if (node.isText && !mark.type.isInSet(node.marks))
			free.push([Math.max(from, pos), Math.min(to, pos + node.nodeSize)]);
	});
	for (const [start, end] of free) tr.addMark(start, end, mark);
};

/**
 * Marks the merge compares documents without — comments. They are not content, so they never decide a merge; they
 * are what one side added to or took from the text, and they travel onto whichever text the merge keeps.
 */
const ignoredMarks = (types: readonly string[], schema: Schema) => {
	const markTypes = types.flatMap((type) => schema.marks[type] ?? []);
	const ignoreCommentNodes = types.includes("comment");

	const strip = (doc: Node): Node => {
		const tr = new Transform(doc);
		for (const type of markTypes) tr.removeMark(0, doc.content.size, type);
		if (ignoreCommentNodes) {
			for (const { pos } of nodeCommentsOf(doc)) tr.setNodeAttribute(pos, "comment", undefined);
		}
		return tr.doc;
	};

	/** What the blocks say once the ignored marks are out of the way, comparable as a string. */
	const textOf = (blocks: JSONContent[]) => JSON.stringify(strip(toDoc(blocks, schema)).content.toJSON());

	/** `target` with the ignored marks `from` added to or removed from `base`; an added one goes where its text still is. */
	const carry = (target: JSONContent[], from: JSONContent[], base: JSONContent[]): JSONContent[] => {
		const targetDoc = toDoc(target, schema);
		const fromDoc = toDoc(from, schema);
		const baseDoc = toDoc(base, schema);
		const fromPieces = piecesOf(fromDoc, types);
		const basePieces = piecesOf(baseDoc, types);
		const [fromKeys, baseKeys] = [fromPieces, basePieces].map(
			(pieces) => new Set(pieces.map((p) => keyOf(p.mark))),
		);
		const targetKeys = new Set(piecesOf(targetDoc, types).map((piece) => keyOf(piece.mark)));

		const tr = new Transform(targetDoc);
		for (const { mark } of basePieces) if (!fromKeys.has(keyOf(mark))) tr.removeMark(0, tr.doc.content.size, mark);

		const pairs = correspondingNodes(strip(fromDoc), strip(targetDoc));
		if (ignoreCommentNodes) {
			const fromComments = nodeCommentsOf(fromDoc);
			const fromIds = new Set(fromComments.map(({ comment }) => comment.id));
			const baseIds = new Set(nodeCommentsOf(baseDoc).map(({ comment }) => comment.id));
			for (const { pos, comment } of nodeCommentsOf(targetDoc)) {
				if (baseIds.has(comment.id) && !fromIds.has(comment.id)) tr.setNodeAttribute(pos, "comment", undefined);
			}
			for (const { pos, comment } of fromComments) {
				if (baseIds.has(comment.id)) continue;
				const paired = pairs.get(pos);
				if (paired && !commentOf(tr.doc.nodeAt(paired.pos)))
					tr.setNodeAttribute(paired.pos, "comment", comment);
			}
		}

		for (const piece of fromPieces) {
			const key = keyOf(piece.mark);
			if (baseKeys.has(key) || targetKeys.has(key)) continue;
			const block = pairs.get(piece.block);
			if (!block?.node.isTextblock) continue;
			const offset = locate(piece, inlineText(block.node));
			if (offset === null) continue;
			const at = block.pos + 1 + offset;
			addWhereFree(tr, at, at + piece.text.length, piece.mark);
		}

		return tr.doc.content.toJSON() ?? [];
	};

	return { carry, strip, textOf };
};

export type IgnoredMarks = ReturnType<typeof ignoredMarks>;

export default ignoredMarks;
