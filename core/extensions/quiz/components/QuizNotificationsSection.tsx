import t from "@ext/localization/locale/translate";
import { QuizRecipientsFields } from "@ext/quiz/components/QuizRecipientsFields";
import { SettingsSection } from "@ui-kit/SettingsWindow";

export const QuizNotificationsSection = () => (
	<SettingsSection
		description={t("forms.article-edit-props.tab-descriptions.quiz-notifications")}
		title={t("forms.article-edit-props.tabs.quiz-notifications")}
	>
		<QuizRecipientsFields />
	</SettingsSection>
);
