import type { ParseSpec } from "@ext/markdown/core/edit/logic/Prosemirror/from_markdown";

const heading: ParseSpec = {
	block: "heading",
	getAttrs: (tok) => {
		let attrs = {};
		if (tok.attrs?.id) attrs = { id: tok.attrs.id, isCustomId: true };
		else if (tok.meta?.autoId) attrs = { id: tok.meta.autoId };
		return { level: +tok.tag.slice(1), ...attrs };
	},
};

export default heading;
