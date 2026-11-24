import ElementGroups from "@ext/markdown/core/element/ElementGroups";

const questionAnswerSchema = {
	group: `${ElementGroups.block} ${ElementGroups.listItemContent}`,
	content: `${ElementGroups.paragraph}`,
	draggable: true,
	isolating: true,
	attrs: {
		questionId: { default: null },
		type: { default: "checkbox" },
		answerId: { default: null },
		correct: { default: null },
		showIf: { default: null },
		correctPosition: { default: null },
		correctColumn: { default: null },
		label: { default: null },
		width: { default: null },
		format: { default: null },
		required: { default: null },
		placeholder: { default: null },
		pattern: { default: null },
		minLength: { default: null },
		maxLength: { default: null },
	},
};

export default questionAnswerSchema;
