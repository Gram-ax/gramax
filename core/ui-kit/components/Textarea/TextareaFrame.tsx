import { cn } from "@core-ui/utils/cn";
import type { ComponentPropsWithoutRef, ReactNode } from "react";

export interface TextareaVariant {
	variant?: "default" | "plain";
}

type TextareaFrameProps = TextareaVariant &
	Pick<ComponentPropsWithoutRef<"textarea">, "className" | "disabled" | "readOnly" | "aria-invalid"> & {
		children: ReactNode;
		error?: string;
	};

// The fade masks the field, so its frame and background live outside it.
export const TextareaFrame = ({
	variant,
	className,
	disabled,
	readOnly,
	error,
	"aria-invalid": ariaInvalid,
	children,
}: TextareaFrameProps) => {
	if (variant === "plain") return children;
	const isInvalid = error || ariaInvalid === true || ariaInvalid === "true";
	return (
		<div
			className={cn(
				"flex w-full rounded-lg border border-secondary-border bg-secondary-bg shadow-soft-sm transition-colors",
				"hover:border-primary-border",
				"focus-within:border-secondary-border focus-within:bg-secondary-bg focus-within:shadow-focus",
				"data-[read-only]:border-primary-border data-[read-only]:bg-secondary-bg-hover data-[read-only]:shadow-none",
				"data-[read-only]:hover:bg-secondary-bg-hover data-[read-only]:focus-within:bg-secondary-bg-hover",
				"data-[disabled]:border-primary-border data-[disabled]:bg-secondary-bg-hover data-[disabled]:shadow-soft-sm",
				"data-[invalid]:border-status-error-secondary-border data-[invalid]:shadow-soft-base",
				"data-[invalid]:hover:border-status-error-primary-border data-[invalid]:focus-within:shadow-focus-error",
				className,
			)}
			data-disabled={disabled || undefined}
			data-invalid={isInvalid || undefined}
			data-read-only={readOnly || undefined}
			data-textarea-frame=""
		>
			{children}
		</div>
	);
};
