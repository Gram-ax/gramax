import startInDomain from "@ext/markdown/elements/list/edit/models/orderList/logic/startInDomain";
import { orderedListReference } from "@ext/wordExport/lists/numberingReferences";
import type { WordBlockChild } from "../../../../wordExport/options/WordTypes";
import { wordListInstancesCounter } from "../../table/word/transformer/WordListInstancesCounter";
import { wordNestedListMaxLevel } from "./WordListLevel";
import { WordListRenderer } from "./WordListRenderer";

export const orderListWordLayout: WordBlockChild = async ({ state, tag, addOptions, wordRenderContext }) => {
	const attrs = "attributes" in tag ? tag.attributes : tag.attrs;
	const level = Math.min(attrs.depth ?? 0, wordNestedListMaxLevel);
	const start = startInDomain(attrs.start);
	wordRenderContext.orderedListStarts.add(start, level);
	const instance = wordListInstancesCounter.generateInstanceNumberForList();
	const numbering = { reference: orderedListReference(start, level), level, instance };

	return await WordListRenderer.renderList(state, tag, { ...addOptions, numbering });
};
