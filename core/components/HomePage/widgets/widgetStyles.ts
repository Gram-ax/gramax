import { tv } from "tailwind-variants";

export const widgetCardStyles = tv({
	base: "relative flex h-full w-full min-w-0 overflow-hidden rounded-xl border border-primary-border bg-primary-bg text-primary-fg shadow-sm",
	variants: {
		interactive: {
			true: "cursor-pointer transition-colors hover:border-muted",
		},
	},
});
