import type { UpdateCheckResult } from "@app/resolveModule";

export interface MoveToGesVersionDeps {
	check: (clearCache: boolean) => Promise<UpdateCheckResult>;
	install: () => Promise<void>;
	/** Pause between retries while another check (e.g. the launch-time one) holds the updater. */
	wait: () => Promise<void>;
}

/**
 * Checks for the GES-compatible build, downloads it and installs it (the install restarts the app).
 * A check already running — the launch-time one from `useAutoUpdateCheck` — makes `update_check`
 * answer "in-progress"; the check is then retried until that run releases the updater. The retry
 * does not clear the cache: the running check is pinned to the GES version as well, so the build it
 * downloaded is the one to install. Resolves with the final check result; "update-found" means the
 * install was requested.
 */
export const moveToGesVersion = async ({ check, install, wait }: MoveToGesVersionDeps): Promise<UpdateCheckResult> => {
	let result = await check(true);
	while (result === "in-progress") {
		await wait();
		result = await check(false);
	}
	if (result === "update-found") await install();
	return result;
};
