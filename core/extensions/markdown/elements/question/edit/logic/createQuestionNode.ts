import generateUniqueID from "@core/utils/generateUniqueID";
import type { Node, Schema } from "@tiptap/pm/model";
import { editName } from "../../consts";
import { getDefaultMatrixColumns } from "../../logic/matrixColumns";
import { getAnswerType } from "../../logic/questionTypeTraits";
import type { QuestionType } from "../../types";

export const createQuestionNode = (schema: Schema, type: QuestionType = "one"): Node => {
	const questionId = generateUniqueID();
	const paragraph = schema.nodes.paragraph.create();
	const questionAnswer = schema.nodes.questionAnswer.create(
		{ answerId: generateUniqueID(), questionId, type: getAnswerType(type), correct: null },
		[paragraph.copy()],
	);
	const columns = type === "matrix" ? { columns: getDefaultMatrixColumns() } : {};

	return schema.nodes[editName].create({ id: questionId, type, ...columns }, [paragraph, questionAnswer]);
};
