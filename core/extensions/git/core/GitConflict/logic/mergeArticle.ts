import { CONFLICT_COMPARE_OPTIONS, type ThreeWayMergeResult } from "@ext/git/core/Diff/logic/conflicts/model";
import threeWayMerge from "@ext/git/core/Diff/logic/conflicts/threeWayMerge";
import type { MaterializedMine } from "@ext/git/core/GitConflict/logic/materializeMine";
import type { MaterializedProperties } from "@ext/git/core/GitConflict/logic/materializeMineProperties";
import mergeProperties, {
	type KnowsProperty,
	type PropertyDispute,
} from "@ext/git/core/GitConflict/logic/mergeProperties";
import type { ConflictSides } from "@ext/git/core/GitConflict/logic/readConflictSides";
import type { JSONContent } from "@tiptap/core";
import matter from "gray-matter";
import type { Schema } from "prosemirror-model";

export interface MergedArticle extends ThreeWayMergeResult {
	mineFrom: MaterializedMine["source"];
	props: Record<string, unknown>;
	properties: PropertyDispute[];
	unionedProperties: string[];
}

const mergeArticle = async (
	sides: ConflictSides,
	mine: MaterializedMine,
	mineProps: MaterializedProperties,
	parse: (markdown: string) => Promise<JSONContent>,
	schema: Schema,
	knowsProperty: KnowsProperty,
): Promise<MergedArticle> => {
	const [baseFile, incomingFile] = [matter(sides.base, {}), matter(sides.incoming, {})];
	const [base, incoming] = await Promise.all([baseFile, incomingFile].map((file) => parse(file.content)));
	const properties = mergeProperties(
		baseFile.data as Record<string, unknown>,
		mineProps.props,
		incomingFile.data as Record<string, unknown>,
		knowsProperty,
	);

	return {
		...threeWayMerge(base, mine.doc, incoming, schema, CONFLICT_COMPARE_OPTIONS),
		mineFrom: mine.source,
		properties: properties.disputes,
		props: properties.props,
		unionedProperties: properties.unioned,
	};
};

export default mergeArticle;
