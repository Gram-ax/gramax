const fragmentLinkSchema = {
	attrs: {
		id: { default: null },
		type: { default: null },
		branch: { default: null },
		markupAttrs: { default: null, rendered: false },
		material: { default: null, rendered: false, parseHTML: () => null },
		reference: { default: null, rendered: false, parseHTML: () => null },
		error: { default: null, rendered: false, parseHTML: () => null },
	},
};

export default fragmentLinkSchema;
