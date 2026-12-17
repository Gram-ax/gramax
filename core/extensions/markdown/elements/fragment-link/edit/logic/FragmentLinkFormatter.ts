import {
	type FormatterType,
	getFormatterTypeByContext,
} from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/getFormatterType";
import { Syntax } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/model/Syntax";
import type { MarkSerializerSpec } from "@ext/markdown/core/edit/logic/Prosemirror/to_markdown";
import type ParserContext from "@ext/markdown/core/Parser/ParserContext/ParserContext";
import type { Attrs } from "prosemirror-model";

// Legacy attributes are positional and a reader maps them onto `id` only, so anything else would be misread.
const getMarkupAttrs = (attrs: Attrs, formatter: FormatterType) =>
	formatter.type === Syntax.legacy
		? { id: attrs.id }
		: { ...attrs.markupAttrs, id: attrs.id, type: attrs.type, branch: attrs.branch };

const getFragmentLinkFormatter = (context?: ParserContext): MarkSerializerSpec => {
	const formatter = getFormatterTypeByContext(context);
	return {
		open(_, mark) {
			const id = mark.attrs.id;
			if (!id) return "";
			return formatter.openTag("fragment-link", getMarkupAttrs(mark.attrs, formatter));
		},
		close(_, mark) {
			const id = mark.attrs.id;
			if (!id) return "";
			return formatter.closeTag("fragment-link");
		},
		mixable: true,
	};
};

export default getFragmentLinkFormatter;
