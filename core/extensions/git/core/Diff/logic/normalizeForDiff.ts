import type { JSONContent } from "@tiptap/core";

const CELLS = new Set(["tableCell", "tableHeader"]);

// Markdown keeps a column width in the header row only; prosemirror-tables copies it to every
// cell of the column after a row is inserted, which would mark each row as changed.
const withoutBodyColumnWidths = (table: JSONContent): JSONContent => ({
	...table,
	content: table.content?.map((row, index) =>
		index === 0
			? row
			: {
					...row,
					content: row.content?.map((cell) =>
						CELLS.has(cell.type ?? "") && cell.attrs
							? { ...cell, attrs: { ...cell.attrs, colwidth: null } }
							: cell,
					),
				},
	),
});

// An automatic heading id counts the same titles above it, so a section inserted above renumbers the ones below.
const withoutAutomaticId = (heading: JSONContent): JSONContent =>
	heading.attrs?.isCustomId ? heading : { ...heading, attrs: { ...heading.attrs, id: null } };

// Runtime material resolution attrs on fragment-link marks are derived on parse and not saved to markdown.
const withoutFragmentLinkRuntimeAttrs = (node: JSONContent): JSONContent => {
	if (!node.marks?.some((mark) => mark.type === "fragment-link" && mark.attrs)) return node;
	return {
		...node,
		marks: node.marks.map((mark) => {
			if (mark.type !== "fragment-link" || !mark.attrs) return mark;
			const { material: _material, reference: _reference, error: _error, ...attrs } = mark.attrs;
			return { ...mark, attrs };
		}),
	};
};

const LISTS = new Set(["bulletList", "orderedList"]);

// Nothing renders `tight`, and Gramax saves every list tight: the first save of a hand-written
// loose list would mark it as changed.
const withoutTightness = (list: JSONContent): JSONContent => ({ ...list, attrs: { ...list.attrs, tight: true } });

const normalizeForDiff = (content: JSONContent): JSONContent => {
	let normalized = withoutFragmentLinkRuntimeAttrs(content);
	if (normalized.type === "table") normalized = withoutBodyColumnWidths(normalized);
	else if (normalized.type === "heading") normalized = withoutAutomaticId(normalized);
	else if (LISTS.has(normalized.type ?? "")) normalized = withoutTightness(normalized);
	if (!normalized.content) return normalized;
	return { ...normalized, content: normalized.content.map(normalizeForDiff) };
};

export default normalizeForDiff;
