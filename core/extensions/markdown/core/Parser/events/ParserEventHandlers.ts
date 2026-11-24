import EventHandlerProvider from "@core/Event/EventHandlerProvider";
import ScenarioParserEvents from "@ext/markdown/elements/scenario/edit/events/ScenarioParserEvents";
import type MarkdownParser from "../Parser";

export default class ParserEventHandlers extends EventHandlerProvider {
	constructor(parser: MarkdownParser) {
		super();
		this._handlers = [new ScenarioParserEvents(parser)];
	}
}
