import ElementGroups from "@ext/markdown/core/element/ElementGroups";

const scenarioSchema = {
	group: ElementGroups.block,
	content: "step+",
	defining: true,
	isolating: true,
	attrs: {
		title: { default: "" },
		display: { default: "buttons" },
	},
};

export default scenarioSchema;
