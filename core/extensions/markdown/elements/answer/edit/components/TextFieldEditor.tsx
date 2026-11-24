import { TooltipIconButton } from "@components/Atoms/TooltipIconButton";
import t from "@ext/localization/locale/translate";
import { useParentQuestion } from "@ext/markdown/elements/answer/edit/logic/useParentQuestion";
import { InlineValueInput } from "@ext/markdown/elements/question/edit/components/inputEditors/InlineValueInput";
import { SettingsForm } from "@ext/markdown/elements/question/edit/components/settings/SettingsForm";
import { SettingsPopover } from "@ext/markdown/elements/question/edit/components/settings/SettingsPopover";
import type { SettingsContext } from "@ext/markdown/elements/question/logic/settingsSchema";
import { FIELD_SETTINGS_SCHEMA } from "@ext/markdown/elements/question/logic/settingsSchema/field";
import { getFieldPlaceholder } from "@ext/quiz/logic/fieldFormat";
import { NodeViewContent, type NodeViewProps } from "@tiptap/react";
import { IconButton } from "@ui-kit/Button";
import { Input } from "@ui-kit/Input";

export const TextFieldEditor = ({ node, editor, getPos, updateAttributes, deleteNode }: NodeViewProps) => {
	const question = useParentQuestion(editor, getPos, (parent) => ({
		required: !!parent.attrs.required,
		fields: parent.childCount - 1,
	}));
	const { label } = node.attrs;
	const questionRequired = !!question?.required;
	const required = questionRequired && node.attrs.required !== false;
	const context: SettingsContext = {
		type: "text",
		attrs: { ...node.attrs, required, questionRequired },
		answers: [],
		columns: [],
	};

	return (
		<div className="flex min-w-0 flex-col gap-1" contentEditable={false}>
			<div className="flex items-center gap-0.5 text-sm">
				<InlineValueInput
					label={t("editor.question.field.label")}
					onCommit={(text) => updateAttributes({ label: text.trim() || null })}
					placeholder={t("editor.question.field.label")}
					value={label ?? ""}
				/>
				{required && <span className="text-status-error">*</span>}
				<div className="ml-auto flex shrink-0 items-center gap-0.5">
					<SettingsPopover
						summary={FIELD_SETTINGS_SCHEMA.summary(context)}
						title={t("editor.question.field.settings")}
						trigger={
							<IconButton
								aria-label={t("editor.question.field.settings")}
								className="size-6 shrink-0 p-0"
								icon="settings-2"
								size="sm"
								variant="text"
							/>
						}
					>
						<SettingsForm
							context={context}
							errors={FIELD_SETTINGS_SCHEMA.validate(context)}
							isSurvey
							onChange={(patch) =>
								updateAttributes(
									"required" in patch ? { ...patch, required: patch.required ? null : false } : patch,
								)
							}
							schema={FIELD_SETTINGS_SCHEMA}
						/>
					</SettingsPopover>
					{(question?.fields ?? 1) > 1 && (
						<TooltipIconButton
							className="size-6 shrink-0 p-0"
							icon="trash"
							onClick={deleteNode}
							size="sm"
							tooltip={t("editor.question.field.delete")}
							variant="text"
						/>
					)}
				</div>
			</div>
			<Input placeholder={getFieldPlaceholder(node.attrs)} readOnly tabIndex={-1} />
			<NodeViewContent className="hidden" />
		</div>
	);
};
