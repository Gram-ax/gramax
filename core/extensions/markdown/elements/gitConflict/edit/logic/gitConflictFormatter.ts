import {
	MarkdownSerializerState,
	type NodeSerializerSpec,
} from "@ext/markdown/core/edit/logic/Prosemirror/to_markdown";
import { resolutionOrder } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import type { Node } from "prosemirror-model";

const serializeSide = async (state: MarkdownSerializerState, side: Node) => {
	const childState = new MarkdownSerializerState(
		state.nodes,
		state.marks,
		state.globalFormatters,
		state.options,
		state.delim,
	);
	await childState.renderContent(side);
	return childState.out.replace(/\n+$/, "");
};

const gitConflictFormatter: NodeSerializerSpec = async (state, node) => {
	if (node.attrs.resolution) {
		const sides = Array.from({ length: node.childCount }, (_, index) => node.child(index));
		const mine = sides.find((side) => side.attrs.kind === "mine");
		const incoming = sides.find((side) => side.attrs.kind === "incoming");
		// Writing nothing would drop the whole dispute out of the file without a word, and the guard
		// that refuses to save an unresolved conflict cannot see a node that is still in the tree.
		if (!mine || !incoming) throw new Error("A git conflict node is missing one of its sides");
		const bySide = { incoming, mine };
		for (const kind of resolutionOrder(node.attrs.resolution)) await state.renderContent(bySide[kind]);
		return;
	}

	if (node.attrs.raw) {
		state.text(node.attrs.raw, false);
		state.closeBlock(node);
		return;
	}

	const sides = Array.from({ length: node.childCount }, (_, index) => node.child(index));
	const mine = sides.find((side) => side.attrs.kind === "mine");
	const incoming = sides.find((side) => side.attrs.kind === "incoming");
	const base = sides.find((side) => side.attrs.kind === "base");
	if (!mine || !incoming) throw new Error("A git conflict node is missing one of its sides");

	const sideText = async (side: Node) => side.attrs.raw || (await serializeSide(state, side));
	const mineText = await sideText(mine);
	const incomingText = await sideText(incoming);
	// The base and its label go back exactly as git wrote them. Re-serializing the base turns setext
	// into ATX and `+` into `-`, and a rebuilt `|||||||` loses the name of the ancestor git named.
	const baseMarker = base ? `|||||||${base.attrs.label ? ` ${base.attrs.label}` : ""}` : "";
	const baseSection = base ? `${baseMarker}\n${await sideText(base)}\n` : "";
	state.text(
		`<<<<<<< ${mine.attrs.label}\n${mineText}\n${baseSection}=======\n${incomingText}\n>>>>>>> ${incoming.attrs.label}`,
		false,
	);
	state.closeBlock(node);
};

export default gitConflictFormatter;
