import { addEvent, Level, traced } from "@ext/loggers/opentelemetry";
import type { Workspace } from "@ext/workspace/Workspace";
import { TOOLS_SCOPE } from "../model/constants";

export const COALESCE_MS = 250;

export default class ToolsInvalidator {
	private _timer: ReturnType<typeof setTimeout> | null = null;

	constructor(private readonly _workspace: Workspace) {}

	contentChanged(): void {
		if (this._timer) return;
		this._timer = setTimeout(() => {
			this._timer = null;
			this._flush();
		}, COALESCE_MS);
	}

	/** Flushes now, not after `COALESCE_MS`: the client reads its articles back right after the answer. */
	async settle(): Promise<void> {
		if (!this._timer) return;
		clearTimeout(this._timer);
		this._timer = null;
		this._flush();
	}

	private _flush(): void {
		traced("workspace-tools-invalidate", { level: Level.Internal }, () => {
			const marked = this._workspace.getFileStructure().articleScopes.invalidate(TOOLS_SCOPE);
			addEvent("marked", Level.Internal, { count: marked });
		});
	}
}
