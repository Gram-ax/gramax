import { DbTableRenderer } from "@ext/markdown/elements/tabledb/pdf/DbTableRender";
import type { TableWithRefs } from "@ext/tableDB/table";
import type { JSONContent } from "@tiptap/core";

export async function tabledbHandler(node: JSONContent) {
	const table: TableWithRefs = node.attrs.object;
	const dbTableRenderer = new DbTableRenderer();

	const content = await dbTableRenderer.renderDbTable(table);

	return {
		stack: Array.isArray(content) ? content : [content],
	};
}
