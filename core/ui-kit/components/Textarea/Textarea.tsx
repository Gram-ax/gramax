"use client";

import { cn } from "@core-ui/utils/cn";
import type { Textarea as KitField } from "ics-ui-kit/components/textarea";
import type { ComponentPropsWithoutRef } from "react";
import { clientOnly } from "./clientOnly";
import { TextareaFrame, type TextareaVariant } from "./TextareaFrame";

export type TextareaProps = ComponentPropsWithoutRef<typeof KitField> & TextareaVariant;

export const Textarea = clientOnly<TextareaProps>(() =>
	import("ics-ui-kit/components/textarea").then(({ Textarea: Field }) => {
		return ({ variant = "default", className, ...props }: TextareaProps) => (
			<TextareaFrame className={className} variant={variant} {...props}>
				<Field
					className={cn("min-h-15", variant === "plain" && ["rounded-none focus:rounded-none", className])}
					data-plain-field={variant === "plain" ? "" : undefined}
					{...props}
				/>
			</TextareaFrame>
		);
	}),
);
