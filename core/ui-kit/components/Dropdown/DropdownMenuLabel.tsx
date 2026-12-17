import { narrowVariant, useComponentVariant } from "@ui-kit/hooks/useComponentVariant";
import { DropdownMenuLabel as UiKitDropdownMenuLabel } from "ics-ui-kit/components/dropdown";
import { forwardRef } from "react";
import { tv } from "tailwind-variants";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";

type DropdownMenuLabelVariant = "default" | "group";

interface DropdownMenuLabelProps extends ExtractComponentGeneric<typeof UiKitDropdownMenuLabel> {
	variant?: DropdownMenuLabelVariant;
}

const dropdownMenuLabelStyles = tv({
	variants: {
		variant: {
			default: "",
			group: "px-2 py-1.5 text-xs font-light text-muted",
		},
		theme: {
			inverse: "",
		},
	},
	compoundVariants: [
		{
			variant: "group",
			theme: "inverse",
			class: "text-inverse-muted",
		},
	],
	defaultVariants: {
		variant: "default",
	},
});

export const DropdownMenuLabel = forwardRef<HTMLDivElement, DropdownMenuLabelProps>(
	({ variant = "default", className, ...props }, ref) => {
		const theme = narrowVariant(useComponentVariant().variant, ["inverse"]);

		return (
			<UiKitDropdownMenuLabel
				{...props}
				className={dropdownMenuLabelStyles({ variant, theme, className })}
				ref={ref}
			/>
		);
	},
);

DropdownMenuLabel.displayName = UiKitDropdownMenuLabel.displayName;
