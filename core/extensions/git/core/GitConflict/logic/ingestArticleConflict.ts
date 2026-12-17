import { findMergeConflict } from "@ext/git/actions/MergeConflictHandler/logic/MergeConflictFinder";
import type ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import buildConflictDocument, { type ConflictSideLabels } from "@ext/git/core/GitConflict/logic/buildConflictDocument";
import type { MaterializedMine } from "@ext/git/core/GitConflict/logic/materializeMine";
import materializeMine from "@ext/git/core/GitConflict/logic/materializeMine";
import type { MaterializedProperties } from "@ext/git/core/GitConflict/logic/materializeMineProperties";
import materializeMineProperties from "@ext/git/core/GitConflict/logic/materializeMineProperties";
import mergeArticle from "@ext/git/core/GitConflict/logic/mergeArticle";
import type { KnowsProperty, PropertyDispute } from "@ext/git/core/GitConflict/logic/mergeProperties";
import readConflictSides, { readFrozenSide } from "@ext/git/core/GitConflict/logic/readConflictSides";
import type { ArticleConflictRecord } from "@ext/git/core/GitConflict/model/ArticleConflict";
import { countUnresolvedGitConflicts } from "@ext/markdown/elements/gitConflict/edit/logic/containsGitConflict";
import { isStashOrientation } from "@ext/markdown/elements/gitConflict/logic/gitConflict";
import type { JSONContent } from "@tiptap/core";
import type { Schema } from "prosemirror-model";

export interface IngestedConflict {
	doc: JSONContent;
	conflicts: number;
	props: Record<string, unknown>;
	properties: PropertyDispute[];
	unionedProperties: string[];
	mineFrom: MaterializedMine["source"];
	minePropsFrom: MaterializedProperties["source"];
}

const labelsOf = (workingCopy: string): ConflictSideLabels => {
	const [first] = findMergeConflict(workingCopy);
	if (!first) return { incoming: "incoming", mine: "HEAD" };
	return isStashOrientation(first.topRevision, first.bottomRevision)
		? { incoming: first.topRevision, mine: first.bottomRevision }
		: { incoming: first.bottomRevision || "incoming", mine: first.topRevision || "HEAD" };
};

const ingestArticleConflict = async (
	workingCopy: string,
	record: ArticleConflictRecord,
	manifest: ConflictManifestProvider,
	parse: (markdown: string) => Promise<JSONContent>,
	schema: Schema,
	knowsProperty: KnowsProperty,
): Promise<IngestedConflict | null> => {
	const sides = await readConflictSides(record, manifest);
	if (!sides) return null;

	const mineSnapshot = await readFrozenSide(record.mineFallback, manifest);
	const mine = await materializeMine(workingCopy, mineSnapshot, parse);
	if (!mine) return null;

	const mineProps = materializeMineProperties(workingCopy, mineSnapshot);
	if (!mineProps) return null;

	const merged = await mergeArticle(sides, mine, mineProps, parse, schema, knowsProperty);
	const doc = buildConflictDocument(merged, labelsOf(workingCopy), schema);
	return {
		conflicts: countUnresolvedGitConflicts(doc),
		doc,
		mineFrom: merged.mineFrom,
		minePropsFrom: mineProps.source,
		properties: merged.properties,
		props: merged.props,
		unionedProperties: merged.unionedProperties,
	};
};

export default ingestArticleConflict;
