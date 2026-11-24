import { TooltipIconButton } from "@components/Atoms/TooltipIconButton";
import { getEditorStore } from "@core-ui/stores/EditorStore";
import t from "@ext/localization/locale/translate";
import { revealQuestion } from "@ext/markdown/elements/question/edit/logic/revealConditionTarget";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { QuizQuestionRow, QuizQuestionsGroup } from "@ext/quiz/components/QuizQuestionsGroup";
import { useCurrentItemLink, useOpenQuizSettings } from "@ext/quiz/hooks/useOpenQuizSettings";
import type { EditorQuizQuestion } from "@ext/quiz/logic/collectEditorQuestions";

const QuizSettingsButton = ({ itemLink }: { itemLink: ItemLink }) => {
	const openQuizSettings = useOpenQuizSettings(itemLink);
	const label = t("quiz.info.settings");

	return (
		<TooltipIconButton
			aria-label={label}
			className="mr-1 shrink-0"
			icon="settings"
			iconClassName="size-4"
			onClick={openQuizSettings}
			size="sm"
			tooltip={label}
			variant="text"
		/>
	);
};

export const EditorQuizNavigation = ({ questions }: { questions: EditorQuizQuestion[] }) => {
	const itemLink = useCurrentItemLink();
	if (!questions.length) return null;

	return (
		<div className="grid min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)]" data-share-height>
			<QuizQuestionsGroup
				action={itemLink && <QuizSettingsButton itemLink={itemLink} key={itemLink.ref.path} />}
				counter={String(questions.length)}
				counterTooltip={t("quiz.info.total")}
				title={t("quiz.info.title")}
			>
				{questions.map((question, index) => (
					<QuizQuestionRow
						key={question.id}
						onSelect={() => revealQuestion(getEditorStore().editor, question.id)}
						required={question.required}
						title={question.title || `${t("quiz.info.question")} ${index + 1}`}
					/>
				))}
			</QuizQuestionsGroup>
		</div>
	);
};
