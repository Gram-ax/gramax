import { useQuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { resolveNumericSettings } from "@ext/quiz/logic/numericAnswer";
import { shallow } from "zustand/shallow";

export const useNumericAnswer = (questionId: string, answerId: string) => {
	const state = useQuestionsStore((store) => {
		const question = store.questions[questionId];
		const value = question?.selectedAnswers[answerId];
		return {
			type: question?.type,
			title: question?.title,
			min: question?.min,
			max: question?.max,
			step: question?.step,
			unit: question?.unit,
			placeholder: question?.placeholder,
			icon: question?.icon,
			minLabel: question?.minLabel,
			maxLabel: question?.maxLabel,
			value: typeof value === "number" ? value : undefined,
			disabled: store.state.type !== "answering",
			isCorrected: question?.isCorrected,
			correctValue: question?.correctValue,
			submitFailed: store.focusState?.questionId === questionId && store.focusState.state === "error",
			replaceSelectedAnswers: store.replaceSelectedAnswers,
			setInputInvalid: store.setInputInvalid,
		};
	}, shallow);

	const settings = resolveNumericSettings(state.type, {
		min: state.min,
		max: state.max,
		step: state.step,
		unit: state.unit,
	});

	const save = (value: number | undefined) => {
		state.replaceSelectedAnswers(questionId, value === undefined ? {} : { [answerId]: value });
	};

	return { ...state, settings, save };
};
