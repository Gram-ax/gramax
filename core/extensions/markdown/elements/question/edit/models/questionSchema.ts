import ElementGroups from "@ext/markdown/core/element/ElementGroups";
import { QUESTION_SETTING_KEYS } from "@ext/markdown/elements/question/logic/questionAttrs";

const questionSchema = {
	group: `${ElementGroups.block} ${ElementGroups.listItemContent}`,
	content: `paragraph block* ${ElementGroups.answer}+`,
	draggable: true,
	isolating: true,
	attrs: {
		id: { default: null },
		type: { default: "one" },
		required: { default: false },
		multiple: { default: false },
		range: { default: false },
		showIf: { default: null },
		...Object.fromEntries(QUESTION_SETTING_KEYS.map((key) => [key, { default: null }])),
	},
};

export default questionSchema;
