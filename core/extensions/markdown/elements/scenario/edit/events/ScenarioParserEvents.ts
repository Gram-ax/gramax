import type { EventHandlerCollection } from "@core/Event/EventHandlerProvider";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";
import scenarioTokensTransformer from "../logic/scenarioTokensTransformer";

export default class ScenarioParserEvents implements EventHandlerCollection {
	constructor(private readonly _parser: MarkdownParser) {}

	mount() {
		this._parser.events.on("get-edit-transformers", ({ mutable }) => {
			mutable.tokenTransformers.push(scenarioTokensTransformer);
		});
	}
}
