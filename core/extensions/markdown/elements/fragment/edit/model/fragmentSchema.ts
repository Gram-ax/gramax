import ElementGroups from "@ext/markdown/core/element/ElementGroups";

const fragmentSchema = {
	group: `${ElementGroups.block} ${ElementGroups.listItemContent}`,
	attrs: {
		id: { default: null },
		type: { default: null },
		branch: { default: null },
		markupAttrs: { default: null, rendered: false },
		title: { default: null },
		content: { default: {} },
		error: { default: null, rendered: false },
		owner: { default: null, rendered: false, parseHTML: () => null },
		path: { default: null, rendered: false, parseHTML: () => null },
		material: { default: null, rendered: false, parseHTML: () => null },
		reference: { default: null, rendered: false, parseHTML: () => null },
		foreign: { default: false, rendered: false },
	},
};

export default fragmentSchema;
