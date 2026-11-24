import questionColumnSchema from "@ext/markdown/elements/question/edit/models/questionColumnSchema";
import getExtensionOptions from "@ext/markdown/logic/getExtensionOptions";
import { Node } from "@tiptap/core";

// Never part of a document: the question keeps its columns in an attribute, and the formatter builds these nodes to write them.
const QuestionColumn = Node.create({
	...getExtensionOptions({ schema: questionColumnSchema, name: "questionColumn" }),
});

export default QuestionColumn;
