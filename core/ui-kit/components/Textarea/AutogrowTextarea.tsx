"use client";

import { cn } from "@core-ui/utils/cn";
import type { AutogrowTextarea as KitField } from "ics-ui-kit/components/textarea";
import type { ComponentPropsWithoutRef } from "react";
import { clientOnly } from "./clientOnly";
import { TextareaFrame, type TextareaVariant } from "./TextareaFrame";

export type AutogrowTextareaProps = ComponentPropsWithoutRef<typeof KitField> & TextareaVariant;

export const AutogrowTextarea = clientOnly<AutogrowTextareaProps>(() =>
	import("ics-ui-kit/components/textarea").then(({ AutogrowTextarea: Field }) => {
		return ({ variant = "default", className, ...props }: AutogrowTextareaProps) => (
			<TextareaFrame className={className} variant={variant} {...props}>
				<Field
					className={cn(variant === "plain" && ["rounded-none focus:rounded-none", className])}
					data-plain-field={variant === "plain" ? "" : undefined}
					{...props}
				/>
			</TextareaFrame>
		);
	}),
);
