import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "@utils/utils";
import { parse, stringify } from "yaml";
import { withFileLock } from "./toolsRepoLock";

/**
 * The stand keeps its GES config on disk (`ENTERPRISE_CONFIG_PATH`, local storage) and its catalogs on the stand's
 * GitLab. A spec that makes GES write a resource config, or pushes a branch, puts both back the way it found them.
 */

/** GES itself, past the TLS proxy: `enterprise-e2e.sh` exports it; `GES_URL` for a stand started another way. */
const gesUrl = () => {
	const url = env.optional("ENTERPRISE_UPSTREAM") || env("GES_URL");
	return /^https?:\/\//.test(url) ? url : `http://${url}`;
};

const resourceConfigPath = (resourceId: string) =>
	join(env("ENTERPRISE_CONFIG_PATH"), "repositories", `${resourceId}.yaml`);

const groupsConfigPath = () => join(env("ENTERPRISE_CONFIG_PATH"), "groups.yaml");

/** Makes GES drop its cached config and read the files again. */
export const reloadGesConfig = async (): Promise<void> => {
	const res = await fetch(`${gesUrl()}/enterprise/config/update`, { method: "POST" });
	if (!res.ok) throw new Error(`GES config/update: ${res.status} ${await res.text()}`);
};

const snapshotConfig = async (path: string): Promise<() => Promise<void>> => {
	const content = await readFile(path, "utf8");
	return async () => {
		await writeFile(path, content);
		await reloadGesConfig();
	};
};

const changeConfig = async <T>(path: string, change: (config: T) => void): Promise<void> => {
	const config = parse(await readFile(path, "utf8")) as T;
	change(config);
	await writeFile(path, stringify(config));
	await reloadGesConfig();
};

/**
 * Remembers the resource config as it is now; the returned function writes it back and has GES read it again. Hold
 * `withStandConfigLock` around both, or another worker's restore takes away what this one granted.
 */
export const snapshotResourceConfig = (resourceId: string): Promise<() => Promise<void>> =>
	snapshotConfig(resourceConfigPath(resourceId));

/** The same for the groups of the space. */
export const snapshotGroupsConfig = (): Promise<() => Promise<void>> => snapshotConfig(groupsConfigPath());

export const changeResourceMainBranch = (resourceId: string, mainBranch: string) =>
	changeConfig<{ mainBranch: string }>(resourceConfigPath(resourceId), (config) => {
		config.mainBranch = mainBranch;
	});

type RoleAccess = { gxGroups?: string[]; users?: { value: string }[] };

/** Rewrites the roles of a resource, as its settings in the GES admin panel do. */
export const changeResourceAccess = (resourceId: string, change: (access: Record<string, RoleAccess>) => void) =>
	changeConfig<{ access: Record<string, RoleAccess> }>(resourceConfigPath(resourceId), (config) =>
		change(config.access),
	);

export type StandGroup = { name: string; members: string[] };

/** Adds groups of the space, as the GES admin panel does. */
export const addGroups = (groups: Record<string, StandGroup>) =>
	changeConfig<{ groups: Record<string, unknown> }>(groupsConfigPath(), (config) => {
		for (const [id, { name, members }] of Object.entries(groups))
			config.groups[id] = { name, members: members.map((value) => ({ value })) };
	});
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

/** Creates a branch of a stand repository from `ref` through the GitLab API. */
export const createRemoteBranch = async (project: string, branch: string, ref = "master"): Promise<void> => {
	const res = await fetch(
		`${env("GIT_SERVER_URL")}/api/v4/projects/${encodeURIComponent(project)}/repository/branches?branch=${encodeURIComponent(branch)}&ref=${encodeURIComponent(ref)}`,
		{ method: "POST", headers: { "PRIVATE-TOKEN": env("GIT_SERVER_TOKEN") } },
	);
	if (!res.ok) throw new Error(`GitLab create branch ${branch}: ${res.status} ${await res.text()}`);
};

/** Deletes a branch of a stand repository through the GitLab API; a branch that is not there is fine. */
export const deleteRemoteBranch = async (project: string, branch: string): Promise<void> => {
	const res = await fetch(
		`${env("GIT_SERVER_URL")}/api/v4/projects/${encodeURIComponent(project)}/repository/branches/${encodeURIComponent(branch)}`,
		{ method: "DELETE", headers: { "PRIVATE-TOKEN": env("GIT_SERVER_TOKEN") } },
	);
	if (!res.ok && res.status !== 404)
		throw new Error(`GitLab delete branch ${branch}: ${res.status} ${await res.text()}`);
};
