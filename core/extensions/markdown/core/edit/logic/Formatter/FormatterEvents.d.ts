import type { Event } from "@core/Event/EventEmitter";
import type ParserContext from "@ext/markdown/core/Parser/ParserContext/ParserContext";
import type { JSONContent } from "@tiptap/core";

type FormatterEvents = Event<"render", { context?: ParserContext; editTree: JSONContent; markdown: string }>;

export default FormatterEvents;
