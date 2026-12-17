import { cn } from "@core-ui/utils/cn";
import { type Input as FramedInput, InputGroup, InputGroupInput, InputGroupText } from "ics-ui-kit/components/input";
import {
	type ChangeEvent,
	type ComponentPropsWithoutRef,
	forwardRef,
	type ReactNode,
	useImperativeHandle,
	useRef,
	useState,
} from "react";
import { InputGroupButton } from "./InputGroupButton";

export type InputProps = ComponentPropsWithoutRef<typeof FramedInput> & {
	/** `panel` sits on a floating panel, without a shadow; `plain` reads as text until edited, with no frame at all. */
	variant?: "default" | "panel" | "plain";
	startIcon?: ReactNode;
	endIcon?: ReactNode;
	showClearIcon?: boolean;
	/** A password or a token: hidden, with a button that shows it. */
	secret?: boolean;
};

const ACTION_ON_HOVER = "hidden group-focus-within/input-group:block group-hover/input-group:block";

/** Through the native setter and event: React then reports the change as if it were typed. */
const clearInput = (input: HTMLInputElement) => {
	Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "");
	input.dispatchEvent(new Event("input", { bubbles: true }));
	input.focus();
};

/** The frame lives on a wrapper, so the fade of a value that does not fit dims the text, not the frame around it. */
const FramedField = forwardRef<HTMLInputElement, InputProps>(
	({ className, variant, startIcon, endIcon, showClearIcon, secret, onChange, type, ...props }, ref) => {
		const inputRef = useRef<HTMLInputElement>(null);
		useImperativeHandle(ref, () => inputRef.current as HTMLInputElement);
		const [isRevealed, setIsRevealed] = useState(false);
		const [typed, setTyped] = useState(props.defaultValue);

		const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
			setTyped(event.target.value);
			onChange?.(event);
		};

		const isEditable = !props.readOnly && !props.disabled;
		const hasValue = Boolean(props.value ?? typed);

		return (
			<InputGroup className={cn(variant === "panel" && "!shadow-none bg-secondary-bg/50", className)}>
				{startIcon && (
					<InputGroupText className="border-r-0! pr-0 text-muted" data-input-start-icon="">
						{startIcon}
					</InputGroupText>
				)}
				<InputGroupInput
					className={cn(
						type === "number" && "pr-3",
						secret && "[&::-ms-reveal]:hidden [&::-ms-clear]:hidden",
					)}
					onChange={handleChange}
					ref={inputRef}
					type={secret ? (isRevealed ? "text" : "password") : type}
					{...props}
				/>
				{showClearIcon && isEditable && hasValue && (
					<InputGroupButton
						className={ACTION_ON_HOVER}
						icon="circle-x"
						onClick={() => inputRef.current && clearInput(inputRef.current)}
						type="button"
					/>
				)}
				{secret && (
					<InputGroupButton
						icon={isRevealed ? "eye-off" : "eye"}
						onClick={() => setIsRevealed((revealed) => !revealed)}
						type="button"
					/>
				)}
				{endIcon && <InputGroupText className="border-l-0 pl-0 text-muted">{endIcon}</InputGroupText>}
			</InputGroup>
		);
	},
);

FramedField.displayName = "FramedField";

export const Input = forwardRef<HTMLInputElement, InputProps>(({ variant = "default", ...props }, ref) => {
	if (variant !== "plain") return <FramedField ref={ref} variant={variant} {...props} />;
	const { className, startIcon, endIcon, showClearIcon, secret, ...plainProps } = props;
	return (
		<input
			className={cn(
				"min-w-0 border-0 bg-transparent p-0 text-inherit outline-hidden placeholder:text-muted",
				className,
			)}
			data-plain-field=""
			ref={ref}
			{...plainProps}
		/>
	);
});

Input.displayName = "Input";
