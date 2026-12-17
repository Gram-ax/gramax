import type { CopyFragmentHandler } from "@ext/markdown/elements/copyArticles/handlers/copyFragmentHandler";
import { type Attrs, Fragment, type Schema } from "@tiptap/pm/model";

export const createCodeBlockFragment = (content: Fragment, schema: Schema, attrs: Attrs): Fragment => {
	const code = content.textBetween(0, content.size, "\n");
	return Fragment.from(schema.nodes.code_block.create(attrs, code ? schema.text(code) : null));
};

export const copyCodeBlockFragment: CopyFragmentHandler = ({ view, slice, plainText }) => {
	const { $from, $to } = view.state.selection;
	const fromNode = $from.node();
	if (fromNode !== $to.node() || !fromNode.type.spec.code) return null;

	return {
		fragment: createCodeBlockFragment(slice.content, view.state.schema, fromNode.attrs),
		plainText,
	};
};
