import { cn } from "@core-ui/utils/cn";
import { type KeyboardEvent, useState } from "react";

interface InlineValueInputProps {
	value: string;
	label: string;
	placeholder?: string;
	invalid?: boolean;
	className?: string;
	onCommit: (text: string) => void;
}

export const InlineValueInput = ({
	value,
	label,
	placeholder,
	invalid,
	className,
	onCommit,
}: InlineValueInputProps) => {
	const [draft, setDraft] = useState<string | null>(null);
	const text = draft ?? value;

	const commit = () => {
		if (draft !== null && draft !== value) onCommit(draft);
		setDraft(null);
	};

	const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.key === "Enter") event.currentTarget.blur();
		if (event.key === "Escape") {
			setDraft(null);
			event.currentTarget.blur();
		}
	};

	return (
		<input
			aria-invalid={invalid}
			aria-label={label}
			className={cn(
				"min-w-[2ch] rounded-md border border-secondary-border bg-secondary-bg px-1.5 py-px leading-tight text-primary-fg outline-none transition-colors",
				"placeholder:text-muted hover:border-primary-border focus:border-primary-border focus:ring-1 focus:ring-primary-border",
				invalid && "border-status-error-border text-status-error",
				className,
			)}
			onBlur={commit}
			onChange={(event) => setDraft(event.target.value)}
			onKeyDown={onKeyDown}
			placeholder={placeholder}
			size={Math.max(text.length, placeholder?.length ?? 0, 1)}
			value={text}
		/>
	);
};
