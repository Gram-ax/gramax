import type { PropsEditorTab } from "@ext/item/actions/propsEditor/logic/usePropsEditorTabs";
import type { SettingDefinition } from "@ext/settings/components/shared";

export const ARTICLE_SETTINGS = {
	title: {
		location: "general",
		title: "forms.article-edit-props.props.title.name",
		description: "forms.article-edit-props.props.title.description",
		keywords: ["имя", "name"],
	},
	description: {
		location: "general",
		title: "forms.article-edit-props.props.description.name",
		description: "forms.article-edit-props.props.description.description",
	},
	fileName: {
		location: "general",
		title: "forms.article-edit-props.props.url.name",
		description: "forms.article-edit-props.props.url.description",
		keywords: ["url", "адрес", "ссылка", "link"],
	},
	expanded: {
		location: "general",
		title: "forms.article-edit-props.props.expanded.name",
		description: "forms.article-edit-props.props.expanded.description",
	},
	searchPhrases: {
		location: "general",
		title: "forms.article-edit-props.props.searchPhrases.name",
		description: "forms.article-edit-props.props.searchPhrases.description",
		keywords: ["поиск", "search"],
	},
	"quiz.mode": {
		location: "quiz",
		title: "quiz.settings.mode.title",
		keywords: ["тест", "опрос", "test", "survey"],
	},
	"quiz.showAnswers": {
		location: "quiz",
		title: "quiz.settings.show-answers.title",
		description: "quiz.settings.show-answers.description",
	},
	"quiz.canRetake": {
		location: "quiz",
		title: "quiz.settings.retake.title",
		description: "quiz.settings.retake.description",
	},
	"quiz.maxAttempts": {
		location: "quiz",
		title: "quiz.settings.max-attempts.title",
	},
	"quiz.timeLimit": {
		location: "quiz",
		title: "quiz.settings.time-limit.title",
	},
	"quiz.shuffleQuestions": {
		location: "quiz",
		title: "quiz.settings.shuffle-questions.title",
		description: "quiz.settings.shuffle-questions.description",
	},
	"quiz.countOfCorrectAnswers": {
		location: "quiz",
		title: "quiz.settings.precent-of-correct-answers.title",
		description: "quiz.settings.precent-of-correct-answers.description",
	},
	aliases: {
		location: "aliases",
		title: "forms.article-edit-props.props.aliases.name",
		description: "forms.article-edit-props.props.aliases.description",
		keywords: ["алиас", "alias", "псевдоним", "редирект", "redirect"],
	},
} as const satisfies Record<string, SettingDefinition<PropsEditorTab>>;

export type ArticleSettingId = keyof typeof ARTICLE_SETTINGS;
