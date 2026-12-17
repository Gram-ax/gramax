import { Icon, type IconCode } from "@ui-kit/Icon";
import type { ReactNode } from "react";
import { tv } from "tailwind-variants";

export type QuizTone = "neutral" | "success" | "warning" | "error";

const tileStyles = tv({
	base: "grid size-8 shrink-0 place-items-center rounded-md",
	variants: {
		tone: {
			neutral: "bg-secondary-bg-hover text-muted",
			success: "bg-status-success-primary-bg text-status-success",
			warning: "bg-status-warning-primary-bg text-status-warning",
			error: "bg-status-error-primary-bg text-status-error",
		},
	},
});

export const QuizIconTile = ({ tone, icon, children }: { tone: QuizTone; icon?: IconCode; children?: ReactNode }) => (
	<div aria-hidden className={tileStyles({ tone })}>
		{children ?? <Icon className="size-4" icon={icon} />}
	</div>
);
