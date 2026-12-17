import { getExecutingEnvironment, isServerMode } from "@app/resolveModule/env";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import { getCatalogSettingsFiles, isCatalogSettingsFile } from "@core/FileStructue/Catalog/catalogSettingsFiles";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { Command } from "../../types/Command";

/** The catalog settings files waiting to be published, as repository paths — the form `storage/publish` takes. */
const getSettingsChanges: Command<{ ctx: Context; catalogName: string }, string[]> = Command.create({
	path: "catalog/getSettingsChanges",

	kind: ResponseKind.json,

	async do({ catalogName }) {
		const workspace = this._app.wm.current();
		const catalog = await workspace.getContextlessCatalog(catalogName);
		if (!catalog?.repo || catalog.repo instanceof BrokenRepository || catalog.repo.gvc === null) return [];

		// The same reading of the changes as `versionControl/statuses`, which the publish button counts.
		if (getExecutingEnvironment() !== "web" && !isServerMode()) await catalog.repo.gvc.add();
		const changes = await catalog.repo.gvc.getChanges("index");

		const settingsFiles = getCatalogSettingsFiles(catalog);
		return changes
			.filter(({ path, status }) =>
				isCatalogSettingsFile(path.value, settingsFiles, status === FileStatus.delete),
			)
			.map((change) => change.path.value);
	},

	params(ctx, q) {
		return { ctx, catalogName: q.catalogName };
	},
});

export default getSettingsChanges;
