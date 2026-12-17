import type { FormatterType } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/getFormatterType";
import type { NodeSerializerSpec } from "@ext/markdown/core/edit/logic/Prosemirror/to_markdown";
import { resolveFloat } from "@ext/markdown/elements/float/edit/logic/resolveFloat";

// Older Gramax reads the positional tag's first three values: new attributes go last.
const videoFormatter =
	(formatter: FormatterType): NodeSerializerSpec =>
	(state, node) => {
		const { path, title, scale, width, height, cover, float } = node.attrs;
		state.write(
			formatter.openTag("video", { path, title, scale, width, height, cover, float: resolveFloat(float) }, true),
		);
		state.closeBlock(node);
	};

export default videoFormatter;
