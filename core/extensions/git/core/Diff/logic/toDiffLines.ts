import { isCellsOnlyDeletion } from "@ext/git/core/Diff/logic/deletedColumns";
import type { ProseMirrorDiffLine } from "@ext/git/core/Diff/logic/model/ProseMirrorDiffLine";
import type { GitConflictRegion } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import type { DiffChange } from "@gaurussel/tiptap-diff-utility";
import type { JSONContent } from "@tiptap/core";
import type { Node } from "prosemirror-model";
import { TableMap } from "prosemirror-tables";

const boundsOf = (node: Node, pos: number) => ({ from: pos, to: pos + node.nodeSize - 1 });

// Table and list parts need their parents: a bare row crashes TableMap ("Not a table node") in the popover editor.
const TABLE_PART_PARENTS: Record<string, string[]> = {
	tableRow: ["table"],
	tableCell: ["table", "tableRow"],
	tableHeader: ["table", "tableRow"],
	listItem: ["bulletList"],
	taskItem: ["taskList"],
};

const standalone = (json: JSONContent): JSONContent => {
	const parents = TABLE_PART_PARENTS[json.type ?? ""];
	if (!parents) return json;
	return parents.reduceRight<JSONContent>((inner, type) => ({ type, content: [inner] }), json);
};

const wrapInDoc = (nodes: Node[]) => ({ type: "doc", content: nodes.map((node) => standalone(node.toJSON())) });

export type DiffDocs = { before: Node; after: Node };

const RESOURCE_NODES = new Set(["image", "drawio", "diagrams", "openapi", "video"]);

const itemAround = (doc: Node, pos: number): Node | null => {
	if (pos < 0 || pos > doc.content.size) return null;
	const Pos = doc.resolve(pos);
	for (let depth = Pos.depth; depth > 1; depth--) {
		if (Pos.node(depth).type.name !== "listItem") continue;
		const list = Pos.node(depth - 1);
		return list.type.create(list.attrs, Pos.node(depth));
	}
	return null;
};

const LIST_ITEMS = new Set(["listItem", "taskItem"]);

const inOwnList = (doc: Node, pos: number, node: Node): Node => {
	if (!LIST_ITEMS.has(node.type.name) || pos < 0 || pos > doc.content.size) return node;
	const list = doc.resolve(pos).parent;
	return list.type.create(list.attrs, node);
};

const HEADER_OF_BODY_ROW: Record<string, string> = { row: "none", both: "column" };

const columnWidths = (table: Node): (number | undefined)[] => {
	const widths: (number | undefined)[] = [];
	table.firstChild?.forEach((cell) => {
		for (let i = 0; i < cell.attrs.colspan; i++) widths.push(cell.attrs.colwidth?.[i]);
	});
	return widths;
};

// Markdown keeps column widths in the first row only, and the first row of the popover's table is
// drawn as a header: a body row shown alone takes the widths and drops the header.
const inOwnTable = (doc: Node, pos: number, row: Node): Node => {
	if (row.type.spec.tableRole !== "row" || pos < 0 || pos > doc.content.size) return row;
	const Pos = doc.resolve(pos);
	const table = Pos.parent;
	if (table.type.spec.tableRole !== "table") return row;

	const map = TableMap.get(table);
	const widths = columnWidths(table);
	const rowStart = pos - Pos.start() + 1;
	const cells: Node[] = [];
	row.forEach((cell, offset) => {
		const column = map.colCount(rowStart + offset);
		const colwidth = widths.slice(column, column + cell.attrs.colspan);
		const hasWidths = colwidth.length === cell.attrs.colspan && colwidth.every((width) => width !== undefined);
		cells.push(
			cell.attrs.colwidth || !hasWidths ? cell : cell.type.create({ ...cell.attrs, colwidth }, cell.content),
		);
	});
	const header =
		Pos.index() === 0 ? table.attrs.header : (HEADER_OF_BODY_ROW[table.attrs.header] ?? table.attrs.header);
	return table.type.create({ ...table.attrs, header }, row.type.create(row.attrs, cells));
};

const inOwnContainer = (doc: Node, pos: number, node: Node): Node => inOwnTable(doc, pos, inOwnList(doc, pos, node));

const popoverSides = (change: DiffChange, docs?: DiffDocs): { old: Node[]; current: Node[] } => {
	const plain = {
		old: change.nodeA
			? [
					docs && change.posA !== undefined
						? inOwnContainer(docs.before, change.posA, change.nodeA)
						: change.nodeA,
				]
			: [],
		current: change.nodeB
			? [docs && change.posB !== undefined ? inOwnContainer(docs.after, change.posB, change.nodeB) : change.nodeB]
			: [],
	};
	if (!docs || !change.nodeB || !RESOURCE_NODES.has(change.nodeB.type.name)) return plain;
	if (change.posA === undefined || change.posB === undefined) return plain;

	const oldItem = itemAround(docs.before, change.posA);
	const newItem = itemAround(docs.after, change.posB);
	if (!oldItem || !newItem) return plain;
	return { old: [oldItem], current: [newItem] };
};

const insideConflict = (pos: number | undefined, conflicts: GitConflictRegion[]) =>
	pos !== undefined && conflicts.some((conflict) => pos >= conflict.pos.from && pos <= conflict.pos.to);

const toDiffLines = (
	changes: DiffChange[],
	docs?: DiffDocs,
	conflicts: GitConflictRegion[] = [],
): ProseMirrorDiffLine[] => {
	const lines: ProseMirrorDiffLine[] = conflicts.map((conflict) => ({
		type: "conflict",
		pos: conflict.pos,
		conflict,
	}));

	changes.forEach((change) => {
		if (insideConflict(change.posB ?? change.from, conflicts)) return;
		// Deletions are drawn by the collapse plugin; a margin bar here would duplicate the marker.
		if (change.type === "deleted") return;
		// The deleted column draws its own marker; a bar on every row would repeat it.
		if (isCellsOnlyDeletion(change)) return;

		if (!change.nodeB || change.posB === undefined) return;

		const pos = boundsOf(change.nodeB, change.posB);

		if (change.type === "inserted") {
			lines.push({ type: "added", pos });
			return;
		}

		if (change.type === "moved") return;

		const sides = popoverSides(change, docs);
		lines.push({
			type: "modified",
			pos,
			oldPos: change.nodeA && change.posA !== undefined ? boundsOf(change.nodeA, change.posA) : pos,
			oldNode: change.nodeA,
			oldContent: wrapInDoc(sides.old),
			newContent: wrapInDoc(sides.current),
		});
	});

	return lines.sort((left, right) => left.pos.from - right.pos.from);
};

export default toDiffLines;
