import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "@utils/utils";
import { withFileLock } from "./toolsRepoLock";

/**
 * The stand keeps its GES config on disk (`ENTERPRISE_CONFIG_PATH`, local storage) and its catalogs on the stand's
 * GitLab. A spec that makes GES write a resource config, or pushes a branch, puts both back the way it found them.
 */

/** GES itself, past the TLS proxy: `enterprise-e2e.sh` exports it; `GES_URL` for a stand started another way. */
const gesUrl = () => env.optional("ENTERPRISE_UPSTREAM") || env("GES_URL");

const resourceConfigPath = (resourceId: string) =>
	join(env("ENTERPRISE_CONFIG_PATH"), "repositories", `${resourceId}.yaml`);

/** Makes GES drop its cached config and read the files again. */
export const reloadGesConfig = async (): Promise<void> => {
	const res = await fetch(`${gesUrl()}/enterprise/config/update`, { method: "POST" });
	if (!res.ok) throw new Error(`GES config/update: ${res.status} ${await res.text()}`);
};

/**
 * Remembers the resource config as it is now; the returned function writes it back and has GES read it again. Hold
 * `withStandConfigLock` around both, or another worker's restore takes away what this one granted.
 */
export const snapshotResourceConfig = async (resourceId: string): Promise<() => Promise<void>> => {
	const path = resourceConfigPath(resourceId);
	const content = await readFile(path, "utf8");
	return async () => {
		await writeFile(path, content);
		await reloadGesConfig();
	};
};

/**
 * Remembers a file of the GES config (`groups.yaml`, `repositories/<id>.yaml`) as it is now, or that it is missing; the
 * returned function puts it back and has GES read the config again. Hold `withStandConfigLock` around both.
 */
export const snapshotConfigFile = async (relativePath: string): Promise<() => Promise<void>> => {
	const path = join(env("ENTERPRISE_CONFIG_PATH"), relativePath);
	const content = await readFile(path, "utf8").catch(() => null);
	return async () => {
		if (content === null) await rm(path, { force: true });
		else await writeFile(path, content);
		await reloadGesConfig();
	};
};

/** Reads a file of the GES config. */
export const readConfigFile = (relativePath: string): Promise<string> =>
	readFile(join(env("ENTERPRISE_CONFIG_PATH"), relativePath), "utf8");

/** Writes a file of the GES config; `snapshotConfigFile` first, to put it back. */
export const writeConfigFile = (relativePath: string, content: string): Promise<void> =>
	writeFile(join(env("ENTERPRISE_CONFIG_PATH"), relativePath), content);

/** One spec at a time changing the stand's GES config, across the run's workers. */
export const withStandConfigLock = <T>(run: () => Promise<T>): Promise<T> => withFileLock("ges-stand-config", run);

/** Deletes a branch of a stand repository through the GitLab API; a branch that is not there is fine. */
export const deleteRemoteBranch = async (project: string, branch: string): Promise<void> => {
	const res = await fetch(
		`${env("GIT_SERVER_URL")}/api/v4/projects/${encodeURIComponent(project)}/repository/branches/${encodeURIComponent(branch)}`,
		{ method: "DELETE", headers: { "PRIVATE-TOKEN": env("GIT_SERVER_TOKEN") } },
	);
	if (!res.ok && res.status !== 404)
		throw new Error(`GitLab delete branch ${branch}: ${res.status} ${await res.text()}`);
};
