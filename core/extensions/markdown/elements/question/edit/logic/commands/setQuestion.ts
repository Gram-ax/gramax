import type { RawCommands } from "@tiptap/core";
import type { QuestionType } from "../../../types";
import { createQuestionNode } from "../createQuestionNode";

export const setQuestion: RawCommands["setQuestion"] =
	({ options }: { options: { type: QuestionType } }) =>
	({ commands, editor }) =>
		commands.insertContent(createQuestionNode(editor.schema, options?.type));
