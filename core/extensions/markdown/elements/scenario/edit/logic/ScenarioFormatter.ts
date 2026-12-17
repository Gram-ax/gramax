import type { FormatterType } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/getFormatterType";
import XmlFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/XmlFormatter";
import type { NodeSerializerSpec } from "@ext/markdown/core/edit/logic/Prosemirror/to_markdown";

/**
 * A scenario is written with XML tags in every syntax: the legacy square tags carry no indentation, and an indented
 * step body would read back as a code block.
 */
const ScenarioFormatter =
	(_formatter: FormatterType): NodeSerializerSpec =>
	async (state, node) => {
		await state.wrapContainer(
			XmlFormatter.openTag("scenario", {
				title: node.attrs.title || undefined,
				display: node.attrs.display === "list" ? "list" : undefined,
				scale: node.attrs.scale || undefined,
			}),
			XmlFormatter.closeTag("scenario"),
			node,
			async () => await state.renderStructuralChildren(node),
		);
	};

export default ScenarioFormatter;
