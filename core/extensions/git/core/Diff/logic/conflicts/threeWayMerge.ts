import type { CompareOptions } from "@ext/git/core/Diff/logic/compareDocuments";
import changedRegions, { type ChangedRegion } from "@ext/git/core/Diff/logic/conflicts/changedRegions";
import ignoredMarks, { type IgnoredMarks } from "@ext/git/core/Diff/logic/conflicts/ignoredMarks";
import {
	CONFLICT_COMPARE_OPTIONS,
	type ThreeWayConflict,
	type ThreeWayMergeResult,
} from "@ext/git/core/Diff/logic/conflicts/model";
import type { JSONContent } from "@tiptap/core";
import type { Node, Schema } from "prosemirror-model";

type Side = "mine" | "incoming";
type SidedRegion = ChangedRegion & { side: Side };

interface Group {
	from: number;
	to: number;
	regions: SidedRegion[];
}

const toNode = (doc: JSONContent | Node, schema: Schema): Node =>
	typeof (doc as Node).nodeSize === "number" ? (doc as Node) : schema.nodeFromJSON(doc as JSONContent);

/**
 * Whether a region belongs to the group being built.
 *
 * An insertion is an empty interval, and it disputes another one only in the same gap. Sitting at
 * the edge of a block the other side rewrote is not a dispute: the two outcomes compose — the new
 * block goes in front of the rewritten one — and asking about that would make every paragraph added
 * next to an edit look like a disagreement.
 */
const belongsTo = (group: Group, region: ChangedRegion): boolean => {
	if (region.from === region.to) {
		return group.from === group.to
			? region.from === group.from
			: region.from > group.from && region.from < group.to;
	}
	return group.from === group.to
		? group.from > region.from && group.from < region.to
		: region.from < group.to && group.from < region.to;
};

const groupRegions = (mine: ChangedRegion[], incoming: ChangedRegion[]): Group[] => {
	const regions: SidedRegion[] = [
		...mine.map((region) => ({ ...region, side: "mine" as const })),
		...incoming.map((region) => ({ ...region, side: "incoming" as const })),
	].sort((left, right) => left.from - right.from || left.to - right.to);

	const groups: Group[] = [];
	for (const region of regions) {
		const current = groups[groups.length - 1];
		if (current && belongsTo(current, region)) {
			current.to = Math.max(current.to, region.to);
			current.regions.push(region);
			continue;
		}
		groups.push({ from: region.from, regions: [region], to: region.to });
	}
	return groups;
};

/** What one side leaves in a span of base blocks: its own where it changed them, the base elsewhere. */
const outcomeOf = (group: Group, side: Side, base: Node): JSONContent[] => {
	const blocks: JSONContent[] = [];
	let index = group.from;

	for (const region of group.regions.filter((region) => region.side === side)) {
		for (; index < region.from; index++) blocks.push(base.child(index).toJSON());
		blocks.push(...region.blocks);
		index = Math.max(index, region.to);
	}
	for (; index < group.to; index++) blocks.push(base.child(index).toJSON());

	return blocks;
};

const baseBlocks = (group: Group, base: Node): JSONContent[] => {
	const blocks: JSONContent[] = [];
	for (let index = group.from; index < group.to; index++) blocks.push(base.child(index).toJSON());
	return blocks;
};

/**
 * Both sides produced the same thing, so there is nothing to ask about.
 *
 * Compared as serialized trees: both sides come out of `toJSON` on one schema, so the same content
 * has the same text.
 */
const sameOutcome = (left: JSONContent[], right: JSONContent[]) => JSON.stringify(left) === JSON.stringify(right);

/**
 * The one outcome of blocks both sides changed, or null when they disagree about the text. The marks
 * the merge ignores never make a dispute: the side that only changed them has them carried onto the
 * text of the other.
 */
const reconcile = (
	mine: JSONContent[],
	incoming: JSONContent[],
	base: JSONContent[],
	marks: IgnoredMarks,
): JSONContent[] | null => {
	if (sameOutcome(mine, incoming)) return mine;

	const [mineText, incomingText, baseText] = [mine, incoming, base].map(marks.textOf);
	if (mineText === incomingText) return marks.carry(mine, incoming, base);
	if (mineText === baseText) return marks.carry(incoming, mine, base);
	if (incomingText === baseText) return marks.carry(mine, incoming, base);
	return null;
};

/**
 * Merges three versions of a document into one, and says what it could not decide.
 *
 * A change only one side made is applied. A change both sides made to the same blocks is applied
 * once when they agree and left as a conflict when they do not — the merged document keeps the base
 * blocks there, so the result is always something that opens.
 */
const threeWayMerge = (
	base: JSONContent | Node,
	mine: JSONContent | Node,
	incoming: JSONContent | Node,
	schema: Schema,
	options: CompareOptions = CONFLICT_COMPARE_OPTIONS,
): ThreeWayMergeResult => {
	const baseDoc = toNode(base, schema);
	const marks = ignoredMarks(options.ignoreMarks ?? [], schema);
	const groups = groupRegions(
		changedRegions(baseDoc, toNode(mine, schema), schema, options),
		changedRegions(baseDoc, toNode(incoming, schema), schema, options),
	);

	const content: JSONContent[] = [];
	const disputes: { blocks: number; index: number; mine: JSONContent[]; incoming: JSONContent[] }[] = [];
	let index = 0;

	for (const group of groups) {
		for (; index < group.from; index++) content.push(baseDoc.child(index).toJSON());

		const sides = new Set(group.regions.map((region) => region.side));
		const mineOutcome = sides.has("mine") ? outcomeOf(group, "mine", baseDoc) : null;
		const incomingOutcome = sides.has("incoming") ? outcomeOf(group, "incoming", baseDoc) : null;

		const kept = baseBlocks(group, baseDoc);
		const outcome =
			mineOutcome && incomingOutcome
				? reconcile(mineOutcome, incomingOutcome, kept, marks)
				: (mineOutcome ?? incomingOutcome ?? []);

		if (outcome) {
			content.push(...outcome);
		} else {
			disputes.push({ blocks: kept.length, incoming: incomingOutcome, index: content.length, mine: mineOutcome });
			content.push(...kept);
		}

		index = group.to;
	}
	for (; index < baseDoc.childCount; index++) content.push(baseDoc.child(index).toJSON());

	const merged = { content, type: "doc" };
	const positions = [0];
	schema.nodeFromJSON(merged).forEach((child) => positions.push(positions[positions.length - 1] + child.nodeSize));

	const conflicts: ThreeWayConflict[] = disputes.map((dispute) => ({
		base: content.slice(dispute.index, dispute.index + dispute.blocks),
		from: positions[dispute.index],
		incoming: dispute.incoming,
		mine: dispute.mine,
		to: positions[dispute.index + dispute.blocks],
	}));

	return { conflicts, doc: merged };
};

export default threeWayMerge;
