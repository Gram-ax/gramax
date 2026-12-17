import { cn } from "@core-ui/utils/cn";
import { type KeyboardEvent, useState } from "react";

interface InlineValueInputProps {
	value: string;
	label: string;
	placeholder?: string;
	invalid?: boolean;
	className?: string;
	wrap?: boolean;
	onCommit: (text: string) => void;
}

export const InlineValueInput = ({
	value,
	label,
	placeholder,
	invalid,
	className,
	wrap,
	onCommit,
}: InlineValueInputProps) => {
	const [draft, setDraft] = useState<string | null>(null);
	const text = draft ?? value;

	const commit = () => {
		if (draft !== null && draft !== value) onCommit(draft);
		setDraft(null);
	};

	const onKeyDown = (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
		if (event.key === "Enter") {
			event.preventDefault();
			event.currentTarget.blur();
		}
		if (event.key === "Escape") {
			setDraft(null);
			event.currentTarget.blur();
		}
	};

	const fieldClassName = cn(
		"text-fade-none min-w-[2ch] rounded-md border border-secondary-border bg-secondary-bg px-1.5 py-px leading-tight text-primary-fg outline-hidden transition-colors",
		"placeholder:text-muted hover:border-primary-border focus:border-primary-border focus:ring-1 focus:ring-primary-border",
		invalid && "border-status-error-secondary-border text-status-error",
		className,
	);

	if (wrap)
		return (
			<span className="grid w-full">
				<span
					aria-hidden
					className={cn(fieldClassName, "invisible col-start-1 row-start-1 whitespace-pre-wrap break-words")}
				>
					{`${text || placeholder || ""} `}
				</span>
				<textarea
					aria-invalid={invalid}
					aria-label={label}
					className={cn(fieldClassName, "col-start-1 row-start-1 resize-none overflow-hidden")}
					onBlur={commit}
					onChange={(event) => setDraft(event.target.value)}
					onKeyDown={onKeyDown}
					placeholder={placeholder}
					rows={1}
					value={text}
				/>
			</span>
		);

	return (
		<input
			aria-invalid={invalid}
			aria-label={label}
			className={fieldClassName}
			onBlur={commit}
			onChange={(event) => setDraft(event.target.value)}
			onKeyDown={onKeyDown}
			placeholder={placeholder}
			size={Math.max(text.length, placeholder?.length ?? 0, 1)}
			value={text}
		/>
	);
};
