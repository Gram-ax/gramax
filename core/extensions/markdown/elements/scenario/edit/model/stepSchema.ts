import ElementGroups from "@ext/markdown/core/element/ElementGroups";

const stepSchema = {
	content: `${ElementGroups.block}+`,
	defining: true,
	isolating: true,
	attrs: {
		id: { default: "" },
		title: { default: "" },
		choices: {
			default: [],
			parseHTML: (node: HTMLElement) => JSON.parse(node.getAttribute("choices") || "[]"),
			renderHTML: (attrs: { choices: unknown }) => ({ choices: JSON.stringify(attrs.choices ?? []) }),
		},
	},
};

export default stepSchema;
