/** One line of the home top menu status: what is loading or failed, and what the user can do about it. */
export type HomeStatus = {
	kind: "loading" | "warning" | "error";
	title: string;
	text?: string;
	hint?: string;
	retry?: { label: string; run: () => void };
};

export const HOME_STATUS_ICONS = {
	loading: { icon: "loader-circle", className: "", iconClassName: "animate-spin motion-reduce:animate-none" },
	warning: { icon: "triangle-alert", className: "text-status-warning-fg", iconClassName: "" },
	error: { icon: "alert-circle", className: "text-status-error-fg", iconClassName: "" },
} as const;
