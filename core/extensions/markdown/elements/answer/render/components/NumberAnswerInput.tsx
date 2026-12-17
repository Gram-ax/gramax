import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { useNumericAnswer } from "@ext/markdown/elements/answer/render/logic/useNumericAnswer";
import type { NumericSettings } from "@ext/markdown/elements/question/types";
import { getValidationError } from "@ext/quiz/logic/fieldFormat";
import { formatNumericValue, numericValueSchema, parseNumberInput } from "@ext/quiz/logic/numericAnswer";
import { InputGroup, InputGroupInput, InputGroupText } from "@ui-kit/Input";
import { useId, useState } from "react";

interface AnswerInputProps {
	questionId: string;
	answerId: string;
}

const getTextError = (text: string, settings: NumericSettings): string | null =>
	text.trim() ? getValidationError(numericValueSchema(settings), parseNumberInput(text)) : null;

const toAcceptedValue = (text: string, settings: NumericSettings): number | undefined =>
	getTextError(text, settings) ? undefined : (parseNumberInput(text) ?? undefined);

export const NumericCorrectNote = ({
	isCorrected,
	correctValue,
	unit,
}: {
	isCorrected?: boolean;
	correctValue?: number;
	unit?: string;
}) => {
	if (isCorrected !== false || correctValue === undefined) return null;
	return (
		<span className="text-status-success text-sm">
			{t("quiz.select.correct")}: {formatNumericValue(correctValue, unit)}
		</span>
	);
};

export const NumberAnswerInput = ({ questionId, answerId }: AnswerInputProps) => {
	const {
		title,
		placeholder,
		value,
		settings,
		disabled,
		isCorrected,
		correctValue,
		submitFailed,
		save,
		setInputInvalid,
	} = useNumericAnswer(questionId, answerId);
	const [text, setText] = useState(() => (value === undefined ? "" : String(value)));
	const [touched, setTouched] = useState(false);
	const errorId = useId();

	const [syncedValue, setSyncedValue] = useState(value);
	if (value !== syncedValue) {
		setSyncedValue(value);
		if (toAcceptedValue(text, settings) !== value) setText(value === undefined ? "" : String(value));
	}

	const error = getTextError(text, settings);
	const showError = !!error && (touched || submitFailed);

	const change = (next: string) => {
		setText(next);
		const nextError = getTextError(next, settings);
		setInputInvalid(questionId, !!nextError);
		save(nextError ? undefined : (parseNumberInput(next) ?? undefined));
	};

	return (
		<div className="flex flex-col gap-1">
			<InputGroup
				className={cn(
					isCorrected === true && "!border-status-success-secondary-border !bg-status-success-bg",
					isCorrected === false && "!border-status-error-secondary-border !bg-status-error-bg",
				)}
			>
				<InputGroupInput
					aria-describedby={showError ? errorId : undefined}
					aria-invalid={showError}
					aria-label={title}
					disabled={disabled}
					inputMode="decimal"
					onBlur={() => setTouched(true)}
					onChange={(event) => change(event.target.value)}
					placeholder={placeholder ?? t("quiz.number.placeholder")}
					value={text}
				/>
				{settings.unit && <InputGroupText>{settings.unit}</InputGroupText>}
			</InputGroup>
			{showError && (
				<span className="text-status-error text-sm" id={errorId}>
					{error}
				</span>
			)}
			<NumericCorrectNote correctValue={correctValue} isCorrected={isCorrected} unit={settings.unit} />
		</div>
	);
};
