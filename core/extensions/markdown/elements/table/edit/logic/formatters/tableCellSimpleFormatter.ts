import type { NodeSerializerSpec } from "@ext/markdown/core/edit/logic/Prosemirror/to_markdown";
import type { Node } from "prosemirror-model";

const width = (node: Node) => {
	const columns = node.attrs.colwidth as number[] | null;
	const px = Math.round(columns?.[0] ?? 0);
	return Number.isSafeInteger(px) && px > 0 ? ` {width=${px}px}` : "";
};

const tableCellSimple: NodeSerializerSpec = async (state, node) => {
	state.write("|");
	await state.renderInline(node);
	state.write(width(node));
};

export default tableCellSimple;
