/**
 * A choice lives in the attributes of its step and never becomes a node of the document. The schema still knows it:
 * the parser types a tag only when the schema has a node of that name, and otherwise turns it into a read-only
 * markdown block that the step could not fold into its attributes.
 */
const choiceSchema = {
	atom: true,
	attrs: {
		to: { default: "" },
		text: { default: "" },
	},
};

export default choiceSchema;
