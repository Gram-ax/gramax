import type { FormatterType } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/getFormatterType";
import { MARKDOC_NODES } from "@ext/markdown/elements/md/model/markdocNodes";

export interface MarkupTag {
	tag: string;
	attributes?: Record<string, unknown>;
	part: "open" | "close" | "self";
}

const markupTag = ({ tag, attributes, part }: MarkupTag, formatter: FormatterType) =>
	part === "close" ? formatter.closeTag(tag) : formatter.openTag(tag, attributes ?? {}, part === "self");

const markdocNodeMarkdown = (type: string, markup: Record<string, string>, formatter: FormatterType): string => {
	const node = MARKDOC_NODES[type];
	if (node.tag === "formula") return markup.content;
	if (type === "variable") return `{% ${markup.name} %}`;
	if (type === "annotation") return `{${markup.info}}`;
	if (type === "markup") return markupTag(markup as unknown as MarkupTag, formatter);
	const attrs = Object.fromEntries(node.markup.map((name) => [name, markup[name] || ""]));
	return formatter.openTag(node.tag, attrs, true);
};

export default markdocNodeMarkdown;
