import type Application from "@app/types/Application";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import { uniqueNameWithIndex } from "@core/utils/uniqueName";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import { span, traced } from "@ext/loggers/opentelemetry";
import type { ClientWorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import assert from "assert";

// Temporary: the catalog menu let these organizations' members move catalogs into Default Space, which they cannot open.
const AFFECTED_ORGANIZATION_IDS = ["6dtad", "zpie8", "4w5zg"];

const organizationIdOf = (cloudUrl: string) => new URL(cloudUrl).hostname.split(".")[0];

const diskFileProviderOf = (fp: unknown): DiskFileProvider => {
	assert(fp instanceof DiskFileProvider, "returning catalogs supports only DiskFileProvider");
	return fp;
};

/** Moves every catalog folder of Default Space into the Cloud workspace; `true` when at least one was moved. */
export const returnDefaultWorkspaceCatalogs = (
	app: Pick<Application, "wm">,
	cloud: ClientWorkspaceConfig,
): Promise<boolean> =>
	traced("cloud-return-default-catalogs", async () => {
		if (!AFFECTED_ORGANIZATION_IDS.includes(organizationIdOf(cloud.enterpriseCloud.url))) return false;

		const { wm } = app;
		const defaultPath = wm.defaultPath().value;
		if (defaultPath === cloud.path || !wm.getWorkspaceConfig(defaultPath)) return false;
		// Moving folders from under the open workspace would leave its catalogs pointing nowhere.
		if (wm.maybeCurrent()?.path() === defaultPath) {
			span()?.addEvent("skip", { reason: "default workspace is open" });
			return false;
		}

		const source = await wm.getUnintializedWorkspace(defaultPath);
		const dirNames = source.getCatalogDirNames();
		if (!dirNames.length) return false;

		const target = await wm.getUnintializedWorkspace(cloud.path);
		const sourceFp = diskFileProviderOf(source.getFileProvider().at(Path.empty));
		const targetFp = diskFileProviderOf(target.getFileProvider().at(Path.empty));
		const takenNames = target.getCatalogDirNames();

		await RepositoryProvider.resetRepo();
		for (const dirName of dirNames) {
			const [targetName] = uniqueNameWithIndex(dirName, takenNames);
			await sourceFp.move(new Path(dirName), new Path(targetName), targetFp);
			takenNames.push(targetName);
			span()?.addEvent("move", { from: dirName, to: targetName });

			const current = wm.maybeCurrent();
			if (current?.path() === cloud.path)
				await current.addCatalog(await current.getFileStructure().getCatalogByPath(new Path(targetName)));
		}

		return true;
	});
