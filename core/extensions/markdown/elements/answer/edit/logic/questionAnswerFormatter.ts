import type { FormatterType } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/getFormatterType";
import type { NodeSerializerSpec } from "@ext/markdown/core/edit/logic/Prosemirror/to_markdown";
import { formatShowIf } from "@ext/quiz/logic/showIf";
import { encodePatternAttr } from "./patternAttr";

export const questionAnswerFormatter =
	(formatter: FormatterType): NodeSerializerSpec =>
	async (state, node) => {
		const attrs: Record<string, unknown> = {
			answerId: node.attrs.answerId,
		};

		if (node.attrs.correct) attrs.correct = "true";
		if (node.attrs.correctColumn) attrs.correct = node.attrs.correctColumn;
		if (node.attrs.correctPosition != null) attrs.correctPosition = String(node.attrs.correctPosition);
		if (node.attrs.label) attrs.label = node.attrs.label;
		if (node.attrs.width && node.attrs.width !== "full") attrs.width = node.attrs.width;
		if (node.attrs.format && node.attrs.format !== "any") attrs.format = node.attrs.format;
		if (node.attrs.required === false) attrs.required = "false";
		if (node.attrs.placeholder) attrs.placeholder = node.attrs.placeholder;
		if (node.attrs.pattern) attrs.pattern = encodePatternAttr(node.attrs.pattern);
		if (node.attrs.minLength != null) attrs.minLength = String(node.attrs.minLength);
		if (node.attrs.maxLength != null) attrs.maxLength = String(node.attrs.maxLength);
		const showIf = formatShowIf(node.attrs.showIf);
		if (showIf) attrs.showIf = showIf;

		await state.wrapContainer(
			formatter.openTag("questionAnswer", attrs),
			formatter.closeTag("questionAnswer"),
			node,
			async () => await state.renderContent(node),
			formatter.indentsContainers,
		);
	};
