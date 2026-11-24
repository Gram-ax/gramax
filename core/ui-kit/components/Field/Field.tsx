import { cn } from "@core-ui/utils/cn";
import { Field as UiKitField } from "ics-ui-kit/components/field";
import type { FieldLayout } from "ics-ui-kit/components/field/Field";
import { type ComponentProps, forwardRef } from "react";

const centeredLabelClassNames: Record<FieldLayout, string | undefined> = {
	horizontal: "justify-center",
	responsive: "lg:justify-center",
	vertical: undefined,
};

export const centeredLabelClassName = (layout: FieldLayout, labelClassName?: string) =>
	cn(centeredLabelClassNames[layout], labelClassName);

type FieldProps = ComponentProps<typeof UiKitField>;

export const Field = forwardRef<HTMLDivElement, FieldProps>(
	({ layout = "horizontal", labelClassName, ...props }, ref) => (
		<UiKitField
			{...props}
			labelClassName={centeredLabelClassName(layout, labelClassName)}
			layout={layout}
			ref={ref}
		/>
	),
);
Field.displayName = "Field";
