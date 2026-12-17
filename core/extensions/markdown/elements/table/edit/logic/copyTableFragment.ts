import type {
	CopyFragmentHandler,
	CreatedFragment,
} from "@ext/markdown/elements/copyArticles/handlers/copyFragmentHandler";
import { tableToTsv } from "@ext/markdown/elements/table/logic/tableTsv";
import { Fragment, type Schema } from "@tiptap/pm/model";

const createTableFragment = (content: Fragment, schema: Schema): CreatedFragment => {
	const tableFragment =
		content.firstChild.type.name === "table"
			? content
			: Fragment.empty.addToStart(schema.nodes.table.create(null, content));
	return {
		fragment: tableFragment,
		plainText: tableToTsv(tableFragment.firstChild),
	};
};

export const copyTableFragment: CopyFragmentHandler = ({ view }) => {
	const { selection, schema } = view.state;
	const { $from, ranges } = selection;
	const parentName = $from.node($from.depth - 2)?.type?.name;
	if (parentName !== "table" || ranges.length <= 1) return null;

	return createTableFragment(selection.content().content, schema);
};
