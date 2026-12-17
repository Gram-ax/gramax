import Path from "@core/FileProvider/Path/Path";
import ResourceManager from "@core/Resource/ResourceManager";
import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";

const resolveDbDiagram = async (markup: Record<string, string>, context: PrivateParserContext) => {
	const primary = markup.moreTags ? (/primary=([^,]*)(,|$)/.exec(markup.moreTags)?.[1] ?? "") : "";
	if (context.getParsingPurpose?.() === "material-usages")
		return { src: markup.path, tags: markup.tags ?? "", primary };
	const path = new Path(markup.path);
	const lm = context.getLinkManager();
	const diagramRef = { storageId: context.getStorageId(), path: lm.getAbsolutePath(path) };
	const diagram = await context.getTablesManager().readDiagram(diagramRef, context);
	if (!diagram) return { src: null, tags: "" };

	const tableResourceManager = new ResourceManager(
		context.fp,
		lm.rootPath.subDirectory(diagramRef.path.parentDirectoryPath),
		lm.rootPath,
	);
	const absoluteSchemaPath = tableResourceManager.getAbsolutePath(new Path(diagram.schema));
	lm.set(path);
	lm.set(lm.rootPath.join(lm.basePath).getRelativePath(absoluteSchemaPath));

	return { src: markup.path, tags: markup.tags ?? "", primary };
};

export default resolveDbDiagram;
