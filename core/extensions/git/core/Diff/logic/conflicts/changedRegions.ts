import compareDocuments, { type CompareOptions } from "@ext/git/core/Diff/logic/compareDocuments";
import type { JSONContent } from "@tiptap/core";
import type { Node, Schema } from "prosemirror-model";

/**
 * One stretch of top-level blocks a side rewrote, said in base coordinates.
 *
 * `[from, to)` are indices of base blocks; `from === to` is an insertion into that gap. `blocks` is
 * what the side has there instead.
 */
export interface ChangedRegion {
	from: number;
	to: number;
	blocks: JSONContent[];
}

interface Anchor {
	base: number;
	side: number;
}

/**
 * Top-level blocks a change reaches into.
 *
 * The engine reports where it can — a list item, a table cell — so a change is attributed to the
 * block that contains it. Reading only the positions it names would leave an edit inside a list
 * invisible here, and a region nobody claims is a region nobody applies.
 */
const touchedBlocks = (doc: Node, positions: number[]): Set<number> => {
	const touched = new Set<number>();
	doc.forEach((child, offset, index) => {
		if (positions.some((position) => position >= offset && position < offset + child.nodeSize)) touched.add(index);
	});
	return touched;
};

const untouchedBlocks = (doc: Node, touched: Set<number>): number[] =>
	Array.from({ length: doc.childCount }, (_unused, index) => index).filter((index) => !touched.has(index));

/**
 * Blocks both documents still share, as pairs of indices.
 *
 * They are not reported: they are what is left once every change is taken out, and they stay in the
 * same order on both sides. If the two lists disagree — in length, or in what a pair actually holds
 * — the alignment cannot be trusted, and the answer is one region over the whole document rather
 * than a guess about which block is which.
 */
const anchorsOf = (base: Node, side: Node, changes: ReturnType<typeof compareDocuments>): Anchor[] | null => {
	const baseUntouched = untouchedBlocks(
		base,
		touchedBlocks(
			base,
			changes.flatMap((change) => (change.posA === undefined ? [] : [change.posA])),
		),
	);
	const sideUntouched = untouchedBlocks(
		side,
		touchedBlocks(
			side,
			changes.flatMap((change) => (change.posB === undefined ? [] : [change.posB])),
		),
	);

	if (baseUntouched.length !== sideUntouched.length) return null;

	const anchors: Anchor[] = [];
	for (const [position, baseIndex] of baseUntouched.entries()) {
		const sideIndex = sideUntouched[position];
		if (JSON.stringify(base.child(baseIndex).toJSON()) !== JSON.stringify(side.child(sideIndex).toJSON())) {
			return null;
		}
		anchors.push({ base: baseIndex, side: sideIndex });
	}
	return anchors;
};

const blocksBetween = (doc: Node, from: number, to: number): JSONContent[] => {
	const blocks: JSONContent[] = [];
	for (let index = from; index < to; index++) blocks.push(doc.child(index).toJSON());
	return blocks;
};

/** A region while it still knows where its blocks came from, which is what joining two of them needs. */
interface Span extends ChangedRegion {
	sideFrom: number;
	sideTo: number;
}

/** Whether `back` puts back, in a gap of its own, blocks that `gone` took out of the base. */
const isRelocation = (base: Node, gone: Span, back: Span) => {
	if (back.from !== back.to || back.blocks.length === 0 || gone.to <= gone.from) return false;

	const removed = blocksBetween(base, gone.from, gone.to).map((block) => JSON.stringify(block));
	const kept = new Set(gone.blocks.map((block) => JSON.stringify(block)));

	return back.blocks.every((block) => {
		const json = JSON.stringify(block);
		return removed.includes(json) && !kept.has(json);
	});
};

/**
 * A move reaches here as two spans — the blocks gone from their old place, the same blocks back in
 * another gap. Applying one of them while the other waits inside a dispute would leave the moved
 * blocks in the document twice, so the two become one span and the move is decided as a whole.
 */
const joinRelocations = (base: Node, side: Node, spans: Span[]): Span[] => {
	for (const gone of spans)
		for (const back of spans) {
			if (gone === back || !isRelocation(base, gone, back)) continue;

			const joined: Span = {
				blocks: [],
				from: Math.min(gone.from, back.from),
				sideFrom: Math.min(gone.sideFrom, back.sideFrom),
				sideTo: Math.max(gone.sideTo, back.sideTo),
				to: Math.max(gone.to, back.to),
			};
			joined.blocks = blocksBetween(side, joined.sideFrom, joined.sideTo);
			const outside = spans.filter(
				(span) => span !== gone && span !== back && (span.to <= joined.from || span.from >= joined.to),
			);

			return joinRelocations(
				base,
				side,
				[...outside, joined].sort((left, right) => left.from - right.from),
			);
		}

	return spans;
};

/**
 * What one side did to the base, block by block.
 *
 * Everything between two shared blocks is one region, however many separate edits the side made in
 * there. That is what keeps a region on block boundaries: a table or a diagram is replaced whole or
 * not at all, and no marker can ever land inside one.
 */
const changedRegions = (base: Node, side: Node, schema: Schema, options: CompareOptions): ChangedRegion[] => {
	const changes = compareDocuments(base, side, schema, options);
	if (changes.length === 0) return [];

	const anchors = anchorsOf(base, side, changes);
	if (!anchors) return [{ blocks: blocksBetween(side, 0, side.childCount), from: 0, to: base.childCount }];

	const spans: Span[] = [];
	let previous: Anchor = { base: -1, side: -1 };

	for (const anchor of [...anchors, { base: base.childCount, side: side.childCount }]) {
		const from = previous.base + 1;
		const to = anchor.base;
		const sideFrom = previous.side + 1;
		const sideTo = anchor.side;

		if (to > from || sideTo > sideFrom)
			spans.push({ blocks: blocksBetween(side, sideFrom, sideTo), from, sideFrom, sideTo, to });
		previous = anchor;
	}

	return joinRelocations(base, side, spans).map(({ from, to, blocks }) => ({ blocks, from, to }));
};

export default changedRegions;
