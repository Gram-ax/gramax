import { getExecutingEnvironment } from "@app/resolveModule/env";
import rustCall from "@app/resolveModule/rustcall";
import { span } from "@ext/loggers/opentelemetry";
import type { WorkspacePath } from "./WorkspaceConfig";

let currentWatcherId: number | undefined;

// One switch at a time: the page keeps the id that resolved last, Rust keeps the watcher registered last,
// and only in request order do the two agree.
let switching: Promise<void> = Promise.resolve();

export const getCurrentWatcherId = (): number | undefined => currentWatcherId;

export const watchWorkspace = (path: WorkspacePath): Promise<void> => {
	switching = switching.then(() => switchWatcher(path));
	return switching;
};

const switchWatcher = async (path: WorkspacePath) => {
	if (currentWatcherId !== undefined) {
		try {
			await rustCall("fs.unwatch_workspace", { id: currentWatcherId });
		} catch (e) {
			span()?.recordException(e);
		}
		currentWatcherId = undefined;
	}

	if (getExecutingEnvironment() === "tauri") {
		try {
			currentWatcherId = await rustCall<number>("fs.watch_workspace", {
				scope: { kind: "disk", root: path },
				opts: {},
			});
		} catch (e) {
			span()?.recordException(e);
		}
	}
};
