import { SectionContainer } from "@ext/catalog/actions/propsEditor/components/Sections/SectionContainer";
import t from "@ext/localization/locale/translate";
import { QuizRecipientsFields } from "@ext/quiz/components/QuizRecipientsFields";
import SectionHeader from "@ext/settings/components/SectionHeader";

export const QuizNotificationsSection = () => (
	<SectionContainer header={<SectionHeader title={t("forms.article-edit-props.tabs.quiz-notifications")} />}>
		<QuizRecipientsFields />
	</SectionContainer>
);
