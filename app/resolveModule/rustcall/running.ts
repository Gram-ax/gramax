import { getExecutingEnvironment } from "@app/resolveModule/env";
import type { RustCallOptions } from "./index";

/** A git call the desktop backend is still running, whichever page started it. */
export type RunningOperation = { id: number; kind: "push" | "clone" | "recover"; repoPath: string };

export const listRunning = async (): Promise<RunningOperation[]> => {
	if (getExecutingEnvironment() !== "tauri") return [];
	const tauri = await import("./tauri");
	return tauri.listRunning();
};

/**
 * Follows a call from {@link listRunning} to its end: `true` when it ended well, a `LibGit2Error` when
 * it failed, `false` when it was over before the page subscribed — its outcome is then unknown.
 */
export const attachRunning = async (operation: RunningOperation, opts: RustCallOptions): Promise<boolean> => {
	if (getExecutingEnvironment() !== "tauri") return false;
	const tauri = await import("./tauri");
	return tauri.attachRunning(operation, opts);
};
