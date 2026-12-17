import type { FormatterType } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/getFormatterType";
import type { NodeSerializerSpec } from "@ext/markdown/core/edit/logic/Prosemirror/to_markdown";
import markdocNodeMarkdown from "@ext/markdown/elements/md/logic/markdocNodeMarkdown";
import { MARKDOC_NODES } from "@ext/markdown/elements/md/model/markdocNodes";

const markdocNodeFormatters = (formatter: FormatterType): Record<string, NodeSerializerSpec> =>
	Object.fromEntries(
		Object.entries(MARKDOC_NODES).map(([type, node]) => [
			type,
			(state, pmNode) => {
				const text = markdocNodeMarkdown(type, pmNode.attrs.markupAttrs ?? {}, formatter);
				if (!node.block) return state.write(text);
				state.text(text, false);
				state.closeBlock(pmNode);
			},
		]),
	);

export default markdocNodeFormatters;
