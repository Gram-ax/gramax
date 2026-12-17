import { TabInitialLoader } from "@ext/enterprise/components/admin/ui-kit/TabInitialLoader";
import t from "@ext/localization/locale/translate";
import { EmptyState } from "@ui-kit/EmptyState";
import { InlineError } from "@ui-kit/InlineError";
import { QuizDashboardHeader } from "./dashboard/QuizDashboardHeader";
import { SurveyDashboard } from "./dashboard/survey/SurveyDashboard";
import { TestDashboard } from "./dashboard/test/TestDashboard";
import { useDashboardScope } from "./dashboard/useDashboardScope";
import { useFormAnswers } from "./dashboard/useFormAnswers";

interface QuizFormViewProps {
	articleId: number;
	title: string;
	version: string | null;
	onBack: () => void;
}

export const QuizFormView = (props: QuizFormViewProps) => (
	<div className="-mx-6 -mb-6 flex-1 min-h-0 overflow-y-auto px-6 pb-6">
		<QuizFormContent {...props} />
	</div>
);

const QuizFormContent = ({ articleId, title, version, onBack }: QuizFormViewProps) => {
	const scope = useDashboardScope(version);
	const { data, isLoading, error, reload } = useFormAnswers(articleId, scope.range);

	if (data?.mode === "survey")
		return (
			<SurveyDashboard
				data={data}
				hasError={Boolean(error)}
				isLoading={isLoading}
				onBack={onBack}
				onRetry={reload}
				scope={scope}
				title={title}
			/>
		);

	if (data)
		return (
			<TestDashboard
				data={data}
				hasError={Boolean(error)}
				isLoading={isLoading}
				onBack={onBack}
				onRetry={reload}
				scope={scope}
				title={title}
			/>
		);

	return (
		<>
			<QuizDashboardHeader
				isLoading={isLoading}
				mode={null}
				onBack={onBack}
				scope={scope}
				title={title}
				versions={[]}
			/>
			{error ? (
				<InlineError
					action={{ text: t("try-again"), onClick: reload }}
					title={t("enterprise.admin.quiz.dashboard.load-error")}
				/>
			) : isLoading ? (
				<TabInitialLoader />
			) : (
				<EmptyState>{t("enterprise.admin.quiz.dashboard.empty")}</EmptyState>
			)}
		</>
	);
};
