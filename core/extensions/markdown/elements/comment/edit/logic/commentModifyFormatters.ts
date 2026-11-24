import { getFormatterTypeByContext } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/getFormatterType";
import {
	CONTAINER_INDENT,
	type MarkdownSerializerState,
	type NodeSerializerSpec,
} from "@ext/markdown/core/edit/logic/Prosemirror/to_markdown";
import type ParserContext from "@ext/markdown/core/Parser/ParserContext/ParserContext";

/** A block that takes one line keeps the wrapper on that line: `<comment id="1"><openapi … /></comment>`. */
const packOneLineBody = (state: MarkdownSerializerState, start: number, openTag: string, closeTag: string) => {
	const bodyStart = start + openTag.length + 1 + state.delim.length + CONTAINER_INDENT.length;
	const body = state.out.slice(bodyStart, state.out.length - state.delim.length - closeTag.length - 1);
	if (body.includes("\n")) return;
	state.out = `${state.out.slice(0, start)}${openTag}${body}${closeTag}`;
};

/**
 * Wraps a node that carries a comment in its attributes. The wrapper is a container like any other; only a
 * block written on one line keeps it on that line. A comment over several blocks repeats its id in each.
 */
const commentModifyFormatters = (formatters: { [node: string]: NodeSerializerSpec }, context?: ParserContext) => {
	const formatter = getFormatterTypeByContext(context);
	const closeTag = formatter.closeTag("comment");

	Object.keys(formatters).forEach((nodeType) => {
		const originalFormatter = formatters[nodeType];

		formatters[nodeType] = async (state, node, ...args): Promise<void> => {
			const id = node.attrs?.comment?.id;
			if (!id) return originalFormatter(state, node, ...args);

			const openTag = formatter.openTag("comment", { id });
			state.write();
			const start = state.out.length;
			await state.writeContainer(openTag, closeTag, () => originalFormatter(state, node, ...args));
			packOneLineBody(state, start, openTag, closeTag);
			state.closed = node;
		};
	});

	return formatters;
};

export default commentModifyFormatters;
