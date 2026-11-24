import type { FormatterType } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/getFormatterType";
import type { NodeSerializerSpec } from "@ext/markdown/core/edit/logic/Prosemirror/to_markdown";

export const questionColumnFormatter =
	(formatter: FormatterType): NodeSerializerSpec =>
	async (state, node) => {
		await state.wrapContainer(
			formatter.openTag("questionColumn", { columnId: node.attrs.columnId }),
			formatter.closeTag("questionColumn"),
			node,
			async () => await state.renderContent(node),
			formatter.indentsContainers,
		);
	};
