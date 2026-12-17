import t from "@ext/localization/locale/translate";
import { getQuestionSchema, type SettingsContext } from "@ext/markdown/elements/question/logic/settingsSchema";
import type { MatrixColumn, QuestionType } from "@ext/markdown/elements/question/types";
import { useIsSurvey } from "@ext/quiz/hooks/useIsSurvey";
import type { Node } from "@tiptap/pm/model";
import type { Editor } from "@tiptap/react";
import { GlassToolbarButton, GlassToolbarIcon } from "@ui-kit/GlassToolbar";
import { getQuestionTypeControls } from "../getQuestionTypeControls";
import { QuestionTypeField } from "./QuestionTypeField";
import { SettingsForm } from "./SettingsForm";
import { SettingsPopover } from "./SettingsPopover";

interface QuestionSettingsButtonProps {
	node: Node;
	editor: Editor;
	getPos: () => number;
}

const toContext = (node: Node): SettingsContext => {
	const answers: SettingsContext["answers"] = [];
	node.forEach((child) => {
		if (child.type.name !== "questionAnswer" || child.attrs.type === "text") return;
		answers.push({ id: child.attrs.answerId, title: child.textContent.trim() });
	});
	return {
		type: node.attrs.type as QuestionType,
		attrs: node.attrs,
		answers,
		columns: (node.attrs.columns ?? []) as MatrixColumn[],
	};
};

export const QuestionSettingsButton = ({ node, editor, getPos }: QuestionSettingsButtonProps) => {
	const isSurvey = useIsSurvey();
	const typeControls = getQuestionTypeControls({ node, editor, getPos, focusOnSelect: false });
	const schema = getQuestionSchema(node.attrs.type as QuestionType);
	const context = toContext(node);
	const title = t("editor.question.settings.title");

	const onChange = (patch: Record<string, unknown>) => {
		if (editor.isDestroyed) return;
		editor.chain().setQuestionSettings(patch, getPos()).run();
	};

	return (
		<SettingsPopover
			summary={schema?.summary(context) ?? ""}
			title={title}
			trigger={
				<GlassToolbarButton aria-label={title} focusable>
					<GlassToolbarIcon icon="settings-2" />
				</GlassToolbarButton>
			}
		>
			<div className="flex flex-col gap-3">
				<QuestionTypeField controls={typeControls} />
				{schema && (
					<SettingsForm
						context={context}
						errors={schema.validate(context)}
						isSurvey={isSurvey}
						onChange={onChange}
						schema={schema}
					/>
				)}
			</div>
		</SettingsPopover>
	);
};
