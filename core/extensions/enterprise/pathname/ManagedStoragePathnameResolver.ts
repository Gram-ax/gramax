import type { EventHandlerCollection } from "@core/Event/EventHandlerProvider";
import type { Workspace } from "@ext/workspace/Workspace";
import { toManagedStoragePathname } from "./toManagedStoragePathname";

export default class ManagedStoragePathnameResolver implements EventHandlerCollection {
	constructor(private _workspace: Workspace) {}

	mount(): void {
		this._workspace.getFileStructure().events.on("catalog-pathname-resolve", async ({ pathnameData, mutable }) => {
			mutable.pathname = toManagedStoragePathname(
				await this._workspace.config(),
				pathnameData.sourceName,
				mutable.pathname,
			);
		});
	}
}
