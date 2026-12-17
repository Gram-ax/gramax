import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import type { FieldWidth } from "@ext/markdown/elements/answer/types";
import { useQuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import type { StoredAnswer, StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import {
	FIELD_INPUT_MODE,
	getFieldPlaceholder,
	getValidationError,
	textFieldSchema,
} from "@ext/quiz/logic/fieldFormat";
import { Input } from "@ui-kit/Input";
import { AutogrowTextarea } from "@ui-kit/Textarea";
import { useId, useState } from "react";
import { shallow } from "zustand/shallow";

export const FIELD_WIDTH_CLASS: Record<FieldWidth, string> = {
	full: "basis-full",
	"1/2": "basis-full sm:basis-[calc((100%-0.75rem)/2)]",
	"1/3": "basis-full sm:basis-[calc((100%-1.5rem)/3)]",
	"1/4": "basis-full sm:basis-[calc((100%-2.25rem)/4)]",
};

const fieldClassName =
	"border border-secondary-border bg-secondary-bg hover:bg-secondary-bg-hover transition-colors text-primary-fg hover:border-primary-border";
const inputClassName = `${fieldClassName} has-[input:disabled]:cursor-not-allowed has-[input:disabled]:bg-primary-bg has-[input:disabled]:shadow-soft-sm has-[input:disabled]:pointer-events-none`;
const textareaClassName = `${fieldClassName} data-[disabled]:cursor-not-allowed data-[disabled]:bg-primary-bg data-[disabled]:shadow-soft-sm data-[disabled]:pointer-events-none`;

export const isFieldRequired = (question: Pick<StoredQuestion, "isRequired">, field: StoredAnswer) =>
	!!question.isRequired && field.required !== false;

const isPlainField = (fields: StoredAnswer[]) =>
	fields.length === 1 &&
	!fields[0].label &&
	(!fields[0].format || fields[0].format === "any") &&
	!fields[0].pattern &&
	fields[0].minLength == null &&
	fields[0].maxLength == null;

interface TextFieldProps {
	field: StoredAnswer;
	value: string;
	required: boolean;
	disabled: boolean;
	submitFailed: boolean;
	onChange: (value: string) => void;
}

const TextField = ({ field, value, required, disabled, submitFailed, onChange }: TextFieldProps) => {
	const id = useId();
	const [touched, setTouched] = useState(false);
	const error =
		getValidationError(textFieldSchema(field), value) ??
		(required && !value.trim() && (touched || submitFailed) ? t("quiz.field.required") : null);
	const showError = !!error && (touched || submitFailed);

	return (
		<div className={cn("flex min-w-0 flex-col gap-1", FIELD_WIDTH_CLASS[field.width ?? "full"])}>
			{field.label && (
				<label className="text-sm text-primary-fg" htmlFor={id}>
					{field.label}
					{required && <span className="ml-0.5 text-status-error">*</span>}
				</label>
			)}
			<Input
				aria-describedby={showError ? `${id}-error` : undefined}
				aria-invalid={showError}
				aria-required={required}
				className={inputClassName}
				disabled={disabled}
				id={id}
				inputMode={FIELD_INPUT_MODE[field.format ?? "any"]}
				onBlur={() => setTouched(true)}
				onChange={(event) => onChange(event.target.value)}
				placeholder={getFieldPlaceholder(field)}
				value={value}
			/>
			{showError && (
				<span className="text-sm text-status-error" id={`${id}-error`}>
					{error}
				</span>
			)}
		</div>
	);
};

export const TextFieldsInput = ({ questionId }: { questionId: string }) => {
	const { question, disabled, submitFailed, replaceSelectedAnswers, setInputInvalid } = useQuestionsStore(
		(store) => ({
			question: store.questions[questionId],
			disabled: store.state.type !== "answering",
			submitFailed: store.focusState?.questionId === questionId && store.focusState.state === "error",
			replaceSelectedAnswers: store.replaceSelectedAnswers,
			setInputInvalid: store.setInputInvalid,
		}),
		shallow,
	);
	if (!question) return null;

	const fields = Object.values(question.answers);
	const values = question.selectedAnswers as Record<string, string>;

	const change = (fieldId: string, value: string) => {
		const next = { ...values, [fieldId]: value };
		replaceSelectedAnswers(questionId, next);
		setInputInvalid(
			questionId,
			fields.some((field) => !!getValidationError(textFieldSchema(field), next[field.id] ?? "")),
		);
	};

	if (isPlainField(fields)) {
		const [field] = fields;
		return (
			<AutogrowTextarea
				aria-label={question.title}
				className={textareaClassName}
				disabled={disabled}
				minRows={1}
				onChange={(event) => change(field.id, event.target.value)}
				placeholder={getFieldPlaceholder(field)}
				value={values[field.id] ?? ""}
			/>
		);
	}

	return (
		<div className="flex flex-wrap gap-x-3 gap-y-2">
			{fields.map((field) => (
				<TextField
					disabled={disabled}
					field={field}
					key={field.id}
					onChange={(value) => change(field.id, value)}
					required={isFieldRequired(question, field)}
					submitFailed={submitFailed}
					value={values[field.id] ?? ""}
				/>
			))}
		</div>
	);
};
