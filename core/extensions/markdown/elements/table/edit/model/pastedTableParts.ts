import { Fragment, type Node, type NodeType, Slice } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { isInTable } from "prosemirror-tables";

const isTable = (node: Node) => node.type.spec.tableRole === "table";

const hasOpenCellContext = (slice: Slice) => {
	let content = slice.content;
	for (let depth = 0; depth < Math.min(slice.openStart, slice.openEnd) && content.childCount === 1; depth++) {
		const node = content.firstChild;
		const role = node.type.spec.tableRole;
		if (role === "cell" || role === "header_cell") return true;
		content = node.content;
	}
	return false;
};

const wrapRuns = (content: Fragment, role: "row" | "cell", wrapper: NodeType) => {
	const nodes: Node[] = [];
	let run: Node[] = [];
	const flush = () => {
		if (run.length) nodes.push(wrapper.create(null, run));
		run = [];
	};

	content.forEach((node) => {
		if (node.type.spec.tableRole === role) return run.push(node);
		flush();
		nodes.push(node);
	});
	flush();

	return Fragment.from(nodes);
};

// Rows and cells are in the block group, so a pasted row, or a table cut open at the slice edge, would put rows
// at the article root, outside any table. Inside a table prosemirror-tables pastes them into its cells.
export const wrapPastedTableParts = (slice: Slice) => {
	const { firstChild } = slice.content;
	if (!firstChild || hasOpenCellContext(slice)) return slice;

	const { table, tableRow } = firstChild.type.schema.nodes;
	const content = wrapRuns(wrapRuns(slice.content, "cell", tableRow), "row", table);
	const openStart = isTable(content.firstChild) ? 0 : slice.openStart;
	const openEnd = isTable(content.lastChild) ? 0 : slice.openEnd;

	if (content.eq(slice.content) && openStart === slice.openStart && openEnd === slice.openEnd) return slice;
	return new Slice(content, openStart, openEnd);
};

const pastedTablePartsPlugin = new Plugin({
	key: new PluginKey("pastedTableParts"),
	props: {
		transformPasted: (slice, view) => (isInTable(view.state) ? slice : wrapPastedTableParts(slice)),
	},
});

export default pastedTablePartsPlugin;
