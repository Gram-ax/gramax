import { getEditorStore } from "@core-ui/stores/EditorStore";
import { renderDirectoryUserOption } from "@ext/enterprise/notifications/directoryUserOption";
import { toRecipientIds, toUserOptions, useRecipientOptions } from "@ext/enterprise/notifications/useRecipientOptions";
import t from "@ext/localization/locale/translate";
import { conditionParentTitle } from "@ext/markdown/elements/question/edit/components/conditionParentTitle";
import { getUserQuestions } from "@ext/markdown/elements/question/edit/logic/conditions";
import { FormField } from "@ui-kit/Form";
import { MultiSelect } from "@ui-kit/MultiSelect";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-kit/Select";
import { TagInput } from "@ui-kit/TagInput";
import { useMemo } from "react";

const useUserQuestionOptions = () =>
	useMemo(() => {
		const editor = getEditorStore().editor;
		if (!editor || editor.isDestroyed) return [];
		return getUserQuestions(editor.state.doc).map((question) => ({
			value: question.id,
			label: conditionParentTitle(question),
		}));
	}, []);

export const QuizRecipientsFields = () => {
	const { loadGroupOptions, loadUserOptions, toGroupOptions } = useRecipientOptions();
	const userQuestionOptions = useUserQuestionOptions();

	return (
		<>
			<FormField
				control={({ field }) => (
					<MultiSelect
						emptyText={t("enterprise.admin.resources.groups.not-found")}
						errorText={t("enterprise.admin.search-error")}
						loadOptions={loadGroupOptions}
						onChange={(options) => field.onChange(toRecipientIds(options))}
						onClear={() => field.onChange([])}
						placeholder={t("quiz.settings.recipients.groups.placeholder")}
						value={toGroupOptions(field.value ?? [])}
					/>
				)}
				layout="vertical"
				name="quiz.recipients.groups"
				title={t("quiz.settings.recipients.groups.title")}
			/>
			<FormField
				control={({ field }) => (
					<MultiSelect
						emptyText={t("enterprise.admin.users.users-not-found")}
						errorText={t("enterprise.admin.search-error")}
						loadMode="input"
						loadOptions={loadUserOptions}
						minInputLength={1}
						onChange={(options) => field.onChange(toRecipientIds(options))}
						onClear={() => field.onChange([])}
						placeholder={t("quiz.settings.recipients.users.placeholder")}
						renderOption={renderDirectoryUserOption}
						searchPlaceholder={t("find2")}
						value={toUserOptions(field.value ?? [])}
					/>
				)}
				layout="vertical"
				name="quiz.recipients.users"
				title={t("quiz.settings.recipients.users.title")}
			/>
			<FormField
				control={({ field, fieldState }) => (
					<TagInput
						invalid={!!fieldState.error}
						onChange={field.onChange}
						placeholder={t("quiz.settings.recipients.emails.placeholder")}
						value={field.value ?? []}
					/>
				)}
				description={t("quiz.settings.recipients.emails.description")}
				layout="vertical"
				name="quiz.recipients.emails"
				title={t("quiz.settings.recipients.emails.title")}
			/>
			<FormField
				control={({ field }) => (
					<Select
						disabled={!userQuestionOptions.length}
						onValueChange={field.onChange}
						value={field.value ?? ""}
					>
						<SelectTrigger onClear={field.value ? () => field.onChange(undefined) : undefined}>
							<SelectValue placeholder={t("quiz.settings.recipients.user-question.placeholder")} />
						</SelectTrigger>
						<SelectContent>
							{userQuestionOptions.map((option) => (
								<SelectItem key={option.value} value={option.value}>
									{option.label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				)}
				description={t("quiz.settings.recipients.user-question.description")}
				layout="vertical"
				name="quiz.recipients.userQuestionId"
				title={t("quiz.settings.recipients.user-question.title")}
			/>
		</>
	);
};
