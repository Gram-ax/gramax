import t from "@ext/localization/locale/translate";

export const CorrectCaption = ({ text }: { text: string }) => (
	<span className="text-sm font-medium text-status-success">
		{t("enterprise.admin.quiz.dashboard.widget.correct-answer", { value: text })}
	</span>
);
