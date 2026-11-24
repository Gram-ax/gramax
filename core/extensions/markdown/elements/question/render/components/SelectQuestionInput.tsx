import t from "@ext/localization/locale/translate";
import { useQuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import type { StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { uniqueOptionLabels } from "@ext/quiz/logic/uniqueOptionLabels";
import type { LoadOptionsParams } from "@ui-kit/AsyncSearchSelect";
import { MultiSelect, type SearchSelectOption } from "@ui-kit/MultiSelect";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-kit/Select";
import { useCallback, useMemo } from "react";
import { shallow } from "zustand/shallow";

const getCorrectTitles = (question: StoredQuestion) =>
	(question.correctAnswers ?? []).map((id) => question.answers[id]?.title).filter(Boolean);

export const SelectQuestionInput = ({ questionId }: { questionId: string }) => {
	const { question, visibleAnswerIds, disabled, selectAnswer, replaceSelectedAnswers } = useQuestionsStore(
		(store) => ({
			question: store.questions[questionId],
			visibleAnswerIds: Object.keys(store.questions[questionId]?.answers ?? {})
				.filter((answerId) => store.visibility.answers.has(answerId))
				.join(","),
			disabled: store.state.type !== "answering",
			selectAnswer: store.selectAnswer,
			replaceSelectedAnswers: store.replaceSelectedAnswers,
		}),
		shallow,
	);
	const answers = question?.answers;

	const options = useMemo<SearchSelectOption[]>(() => {
		const visible = new Set(visibleAnswerIds.split(","));
		const list = Object.values(answers ?? {}).filter((answer) => visible.has(answer.id));
		const labels = uniqueOptionLabels(list.map((answer) => answer.title ?? ""));
		return list.map((answer, i) => ({ value: answer.id, label: labels[i] }));
	}, [answers, visibleAnswerIds]);

	const loadOptions = useCallback(
		async ({ searchQuery }: LoadOptionsParams) => ({
			options: options.filter((option) => option.label.toLowerCase().includes(searchQuery.toLowerCase())),
		}),
		[options],
	);

	if (!question) return null;

	const selectedIds = Object.keys(question.selectedAnswers);
	const correctTitles = getCorrectTitles(question);

	return (
		<div className="flex flex-col gap-1">
			{question.multiple ? (
				<MultiSelect
					disabled={disabled}
					loadOptions={loadOptions}
					onChange={(selected) =>
						replaceSelectedAnswers(
							questionId,
							Object.fromEntries(selected.map((option) => [option.value, true])),
						)
					}
					onClear={() => replaceSelectedAnswers(questionId, {})}
					placeholder={t("quiz.select.placeholder")}
					value={options.filter((option) => selectedIds.includes(String(option.value)))}
				/>
			) : (
				<Select
					disabled={disabled}
					onValueChange={(answerId) => selectAnswer(questionId, answerId, true)}
					value={selectedIds[0] ?? ""}
				>
					<SelectTrigger>
						<SelectValue placeholder={t("quiz.select.placeholder")} />
					</SelectTrigger>
					<SelectContent>
						{options.map((option) => (
							<SelectItem key={option.value} value={String(option.value)}>
								{option.label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			)}
			{correctTitles.length > 0 && (
				<span className="text-status-success text-sm">
					{t("quiz.select.correct")}: {correctTitles.join(", ")}
				</span>
			)}
		</div>
	);
};
