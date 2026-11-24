/** One line of the home top menu status: what is loading or failed, and what the user can do about it. */
export type HomeStatus = {
	kind: "loading" | "warning" | "error";
	title: string;
	text?: string;
	hint?: string;
	retry?: { label: string; run: () => void };
};
