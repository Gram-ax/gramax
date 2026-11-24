import { Answer } from "@ext/markdown/elements/answer/render/components/Answer";
import { pickReaderSettings } from "@ext/markdown/elements/question/logic/questionAttrs";
import { getAnswerType } from "@ext/markdown/elements/question/logic/questionTypeTraits";
import { QuestionsContext } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { createQuestionsStore, type StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import type { QuestionType } from "@ext/markdown/elements/question/types";
import type { Node } from "@tiptap/pm/model";
import { useMemo } from "react";

const NO_STORAGE = { getQuestion: () => ({}), saveQuestion: () => {}, clearQuestions: () => {} };

const inert = (element: HTMLElement | null) => element?.setAttribute("inert", "");

const getPlaceholderAnswerId = (node: Node): string => {
	let answerId = "";
	node.forEach((child) => {
		if (!answerId && child.type.name === "questionAnswer") answerId = child.attrs.answerId;
	});
	return answerId;
};

const toStoredQuestion = (node: Node, answerId: string): StoredQuestion => ({
	id: node.attrs.id,
	order: 0,
	title: "",
	type: node.attrs.type as QuestionType,
	multiple: node.attrs.multiple,
	range: node.attrs.range,
	...pickReaderSettings(node.attrs),
	answers: { [answerId]: { id: answerId, value: false } },
	selectedAnswers: {},
});

export const ReaderInputPreview = ({ node }: { node: Node }) => {
	const answerId = getPlaceholderAnswerId(node);
	const question = toStoredQuestion(node, answerId);
	const key = JSON.stringify(question);
	// biome-ignore lint/correctness/useExhaustiveDependencies: the store is rebuilt when the serialized question changes
	const store = useMemo(() => {
		const created = createQuestionsStore({ [question.id]: question }, NO_STORAGE);
		created.getState().setState({ type: "answering" });
		return created;
	}, [key]);

	return (
		<QuestionsContext.Provider value={store}>
			<div ref={inert}>
				<Answer
					answerId={answerId}
					questionId={question.id}
					type={getAnswerType(question.type, question.multiple)}
				/>
			</div>
		</QuestionsContext.Provider>
	);
};
