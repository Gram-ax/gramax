import { Input } from "@ui-kit/Input";
import { forwardRef, type InputHTMLAttributes, useState } from "react";

interface DraftInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> {
	value: string;
	onValueChange: (value: string) => void;
}

/**
 * An input in a node view. The editor renders node views a moment after the transaction, and a controlled input that
 * waits for it gets its old value back first, which throws the caret to the end; this one shows what was typed at once
 * and takes the value from the document only when the document changes it, as undo does.
 */
const DraftInput = forwardRef<HTMLInputElement, DraftInputProps>(({ value, onValueChange, ...rest }, ref) => {
	const [draft, setDraft] = useState(value);
	const [shown, setShown] = useState(value);
	if (value !== shown) {
		setShown(value);
		setDraft(value);
	}

	return (
		<Input
			variant="plain"
			{...rest}
			onChange={(event) => {
				setDraft(event.target.value);
				onValueChange(event.target.value);
			}}
			ref={ref}
			value={draft}
		/>
	);
});

export default DraftInput;
