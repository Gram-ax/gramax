import type { FormatterType } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/getFormatterType";
import XmlFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/XmlFormatter";
import type { NodeSerializerSpec } from "@ext/markdown/core/edit/logic/Prosemirror/to_markdown";
import normalizeStepAttrs from "@ext/markdown/elements/scenario/model/normalizeStepAttrs";

/** Written with XML tags in every syntax, like the scenario itself (see ScenarioFormatter). */
const StepFormatter =
	(_formatter: FormatterType): NodeSerializerSpec =>
	async (state, node) => {
		const { id, title, choices } = normalizeStepAttrs(node.attrs);
		await state.wrapContainer(
			XmlFormatter.openTag("step", { id, title }),
			XmlFormatter.closeTag("step"),
			node,
			async () => {
				await state.renderContent(node);
				choices.forEach((choice, index) => {
					if (index) state.ensureNewLine();
					state.write(XmlFormatter.openTag("choice", { to: choice.to, text: choice.text }, true));
				});
				if (choices.length) state.closeBlock(node);
			},
		);
	};

export default StepFormatter;
