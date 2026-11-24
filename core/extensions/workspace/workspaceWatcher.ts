import { getExecutingEnvironment } from "@app/resolveModule/env";
import rustCall from "@app/resolveModule/rustcall";
import { addEvent, Level, span, traced } from "@ext/loggers/opentelemetry";
import type { WorkspacePath } from "./WorkspaceConfig";

let currentWatcherId: number | undefined;

// One switch at a time: the page keeps the id that resolved last, Rust keeps the watcher registered last,
// and only in request order do the two agree.
let switching: Promise<void> = Promise.resolve();

export const getCurrentWatcherId = (): number | undefined => currentWatcherId;

export const watchWorkspace = (path: WorkspacePath): Promise<void> => {
	if (getExecutingEnvironment() !== "tauri") return Promise.resolve();

	switching = switching.then(() => switchWatcher(path));
	return switching;
};

const switchWatcher = (path: WorkspacePath) =>
	traced("fs-watch-start", { level: Level.Important, omitResult: true }, async () => {
		const previousWatcherId = currentWatcherId;
		if (previousWatcherId !== undefined) {
			try {
				await rustCall("fs.unwatch_workspace", { id: previousWatcherId });
			} catch (e) {
				span()?.recordException(e);
			}
			currentWatcherId = undefined;
		}

		try {
			currentWatcherId = await rustCall<number>("fs.watch_workspace", {
				scope: { kind: "disk", root: path },
				opts: {},
			});
		} catch (e) {
			span()?.recordException(e);
		}

		addEvent("watch", Level.Important, {
			root: path,
			started: currentWatcherId !== undefined,
			...(currentWatcherId !== undefined && { watcherId: currentWatcherId }),
			...(previousWatcherId !== undefined && { previousWatcherId }),
		});
	});
