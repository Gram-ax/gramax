import Path from "@core/FileProvider/Path/Path";
import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";

const resolveDbTable = async (markup: Record<string, string>, context: PrivateParserContext) => {
	const relativePath = new Path(markup.path);
	const lm = context.getLinkManager();
	lm.set(relativePath);
	const tableRef = { storageId: context.getStorageId(), path: lm.getAbsolutePath(relativePath) };

	try {
		return { object: await context.getTablesManager().getTableWithRefs(tableRef, markup.name, context) };
	} catch (e) {
		return { error: { message: e.message, stack: e.stack } };
	}
};

export default resolveDbTable;
