import type { Article } from "@core/FileStructue/Article/Article";
import type { QuizTestCreate } from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import { pickSettings } from "@ext/markdown/elements/question/logic/questionAttrs";
import type { Question } from "@ext/markdown/elements/question/types";
import type { QuizSettings } from "@ext/quiz/models/types";
import { getArticleId } from "./getIds";

export const buildQuizTestSnapshot = (
	article: Article,
	catalogName: string,
	questions: ReadonlyMap<string, Question>,
	settings: QuizSettings | undefined,
): Omit<QuizTestCreate, "id"> => ({
	articleId: getArticleId(article),
	catalogName,
	articlePath: article.ref.path.value,
	questionsCount: questions.size,
	title: article.getTitle(),
	questions: Array.from(questions.values()).map((question) => ({
		id: question.id,
		type: question.type,
		required: question.required,
		multiple: question.multiple,
		showIf: question.showIf,
		title: question.title,
		...pickSettings(question),
		answers: Object.values(question.answers).map((answer) => ({
			id: answer.id,
			title: answer.title,
			correct: answer.correct,
			showIf: answer.showIf,
			correctPosition: answer.correctPosition,
			correctColumn: answer.correctColumn,
			type: answer.type,
			label: answer.label,
			format: answer.format,
			required: answer.required,
		})),
	})),
	settings: {
		mode: settings?.mode,
		recipients: settings?.recipients,
		countOfCorrectAnswers: settings?.countOfCorrectAnswers,
		canRetake: settings?.canRetake === true,
		...(settings?.timeLimit !== undefined && { timeLimit: settings.timeLimit }),
		...(settings?.maxAttempts !== undefined && { maxAttempts: settings.maxAttempts }),
	},
});
