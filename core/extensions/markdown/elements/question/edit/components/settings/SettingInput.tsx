import { Input } from "@ui-kit/Input";
import { type KeyboardEvent, useState } from "react";

interface SettingInputProps {
	id: string;
	value: string;
	placeholder?: string;
	invalid?: boolean;
	describedBy?: string;
	inputMode?: "text" | "decimal";
	onCommit: (text: string) => void;
}

export const SettingInput = ({
	id,
	value,
	placeholder,
	invalid,
	describedBy,
	inputMode,
	onCommit,
}: SettingInputProps) => {
	const [draft, setDraft] = useState<string | null>(null);

	const commit = () => {
		if (draft !== null && draft !== value) onCommit(draft);
		setDraft(null);
	};

	const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.key === "Enter") commit();
	};

	return (
		<Input
			aria-describedby={describedBy}
			aria-invalid={invalid}
			className="h-8 text-sm"
			id={id}
			inputMode={inputMode}
			onBlur={commit}
			onChange={(event) => setDraft(event.target.value)}
			onKeyDown={onKeyDown}
			placeholder={placeholder}
			value={draft ?? value}
			variant="panel"
		/>
	);
};
