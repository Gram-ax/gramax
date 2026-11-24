import type { NodeSerializerSpec } from "@ext/markdown/core/edit/logic/Prosemirror/to_markdown";

const textFormatter: NodeSerializerSpec = (state, node) => {
	// The reader leaves the text of a link as written, arrows and dashes included.
	const inLink = node.marks.some((mark) => mark.type.name === "link");
	const inFragmentLink = node.marks.some((mark) => mark.type.name === "fragment-link");
	state.text(inFragmentLink ? node.text : node.text.replaceAll("\u00a0", " "), true, !inLink);
};

export default textFormatter;
