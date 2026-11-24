import type { FormatterType } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/getFormatterType";
import type { NodeSerializerSpec } from "@ext/markdown/core/edit/logic/Prosemirror/to_markdown";
import { formatSettingAttrs } from "@ext/markdown/elements/question/logic/questionAttrs";
import type { MatrixColumn } from "@ext/markdown/elements/question/types";
import { formatShowIf } from "@ext/quiz/logic/showIf";
import type { Node } from "@tiptap/pm/model";

const STRUCTURAL_CHILDREN = new Set(["questionColumn", "questionAnswer"]);

const toColumnNodes = (question: Node): Node[] => {
	const { schema } = question.type;
	return ((question.attrs.columns ?? []) as MatrixColumn[]).map((column) =>
		schema.nodes.questionColumn.create(
			{ columnId: column.id },
			schema.nodes.paragraph.create(null, column.title ? schema.text(column.title) : null),
		),
	);
};

const withColumns = (question: Node): Node[] => {
	const children: Node[] = [];
	question.forEach((child) => children.push(child));
	const columns = toColumnNodes(question);
	const firstAnswer = children.findIndex((child) => child.type.name === "questionAnswer");
	children.splice(firstAnswer === -1 ? children.length : firstAnswer, 0, ...columns);
	return children;
};

export const questionFormatter =
	(formatter: FormatterType): NodeSerializerSpec =>
	async (state, node) => {
		const attrs: Record<string, unknown> = { id: node.attrs.id, type: node.attrs.type };
		if (node.attrs.required) attrs.required = "true";
		if (node.attrs.multiple) attrs.multiple = "true";
		if (node.attrs.range) attrs.range = "true";
		const showIf = formatShowIf(node.attrs.showIf);
		if (showIf) attrs.showIf = showIf;
		Object.assign(attrs, formatSettingAttrs(node.attrs));

		await state.wrapContainer(
			formatter.openTag("question", attrs),
			formatter.closeTag("question"),
			node,
			async () => {
				const children = withColumns(node);
				for (let i = 0; i < children.length; i++) {
					const child = children[i];
					// Answers and columns are the structural children of a question, as tabs are of `tabs`: no blank line between them.
					if (
						i &&
						STRUCTURAL_CHILDREN.has(child.type.name) &&
						STRUCTURAL_CHILDREN.has(children[i - 1].type.name)
					)
						state.flushClose(1);
					await state.render(child, node, i);
				}
			},
			formatter.indentsContainers,
		);
	};
