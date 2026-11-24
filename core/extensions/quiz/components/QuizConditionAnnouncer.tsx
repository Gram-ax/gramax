import t from "@ext/localization/locale/translate";
import { conditionParentTitle } from "@ext/markdown/elements/question/edit/components/conditionParentTitle";
import { useQuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { inDocumentOrder, type QuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { isAnswerable } from "@ext/quiz/logic/visibility";
import { useEffect, useRef, useState } from "react";

interface VisibleEntry {
	title: string;
	options: string;
}

const readVisible = (store: QuestionsStore) =>
	JSON.stringify(
		inDocumentOrder(store.questions)
			.filter((question) => isAnswerable(store.visibility, question.id))
			.map((question) => [
				question.id,
				{
					title: conditionParentTitle({ title: question.title, ordinal: question.order + 1 }),
					options: Object.keys(question.answers)
						.filter((answerId) => store.visibility.answers.has(answerId))
						.join(","),
				},
			]),
	);

const quote = (titles: string[]) => titles.map((title) => `«${title}»`).join(", ");

export const describeVisibilityChange = (before: string, after: string) => {
	const previous = new Map<string, VisibleEntry>(JSON.parse(before));
	const current = new Map<string, VisibleEntry>(JSON.parse(after));
	const shown = [...current].filter(([id]) => !previous.has(id)).map(([, entry]) => entry.title);
	const hidden = [...previous].filter(([id]) => !current.has(id)).map(([, entry]) => entry.title);
	const changed = [...current]
		.filter(([id, entry]) => previous.has(id) && previous.get(id).options !== entry.options)
		.map(([, entry]) => entry.title);

	return [
		shown.length && t("quiz.condition.announce.shown", { titles: quote(shown) }),
		hidden.length && t("quiz.condition.announce.hidden", { titles: quote(hidden) }),
		changed.length && t("quiz.condition.announce.options", { titles: quote(changed) }),
	]
		.filter(Boolean)
		.join(" ");
};

/** Tells screen readers which questions and options a condition has just shown or hidden. */
export const QuizConditionAnnouncer = () => {
	const visible = useQuestionsStore(readVisible);
	const userChanged = useQuestionsStore((store) => store.lastChangedQuestionId !== null);
	const previous = useRef(visible);
	const [message, setMessage] = useState("");

	useEffect(() => {
		if (previous.current === visible) return;
		if (userChanged) setMessage(describeVisibilityChange(previous.current, visible));
		previous.current = visible;
	}, [visible, userChanged]);

	return (
		<div aria-live="polite" className="sr-only" role="status">
			{message}
		</div>
	);
};
