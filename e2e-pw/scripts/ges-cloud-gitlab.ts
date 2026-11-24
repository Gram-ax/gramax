#!/usr/bin/env bun
/**
 * The GitLab namespace of one GES Cloud e2e run: a group of its own, so that runs share nothing and the run's Vault,
 * which starts empty, gets a token for each prepared organization.
 *
 *   bun scripts/ges-cloud-gitlab.ts create     creates the run's group in GES_E2E_GITLAB_PARENT_GROUP, prints its path
 *   bun scripts/ges-cloud-gitlab.ts provision  creates the organization prepared for worker GES_E2E_ACCOUNT (default 0)
 *                                              in GES_CLOUD_GITLAB_ROOT_GROUP, as a sign-up does, and puts its token
 *                                              into Vault
 *   bun scripts/ges-cloud-gitlab.ts delete <path>
 *   bun scripts/ges-cloud-gitlab.ts sweep      deletes the groups of runs older than GES_E2E_GITLAB_MAX_AGE_HOURS
 *                                              (default 6): a cancelled job never reaches its own cleanup
 */
import getEnvProxy from "../../services/core/Logic/Proxy/getEnvProxy";
import { GesCloudVaultSecretsStorageFactory } from "../../services/target/enterprise-cloud/src/Infrastructure/DB/GesCloudSecret/GesCloudVaultSecretsStorage/GesCloudVaultSecretsStorageFactory";
import { createGesCloudGitlabAdminApi } from "../../services/target/enterprise-cloud/src/Infrastructure/GitLab/createGesCloudGitlabAdminApi";
import { GesCloudGitLabNamespace } from "../../services/target/enterprise-cloud/src/Infrastructure/GitLab/GesCloudGitLabNamespace";
import { GitLabOrgTokenCreationUseCase } from "../../services/target/enterprise-cloud/src/Infrastructure/GitLab/GitLabOrgTokenCreator";
import { WorkspaceToolsProjectCreator } from "../../services/target/enterprise-cloud/src/Infrastructure/GitLab/WorkspaceToolsProjectCreator";
import { env } from "../utils/utils";
import { seedConfigFromEnv, stderrLogger } from "./ges-cloud-seed";

// GitLab renames a group scheduled for deletion to `<path>-deletion_scheduled-<id>`: the underscore keeps it from matching.
const RUN_GROUP_PATTERN = /^run-(\d+)-[a-z0-9-]+$/;
const SUBGROUPS_PAGE_SIZE = 100;

const envProxy = getEnvProxy();
const adminApi = () => createGesCloudGitlabAdminApi(envProxy, stderrLogger);
const parentGroup = () => env("GES_E2E_GITLAB_PARENT_GROUP").replace(/^\/+|\/+$/g, "");

const newRunGroupName = () => {
	const runId = (env.optional("GX_E2E_RUN_ID") ?? `local-${process.env.USER ?? "user"}`)
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-");
	return `run-${Math.floor(Date.now() / 1000)}-${runId}`;
};

const gitlabRequest = (path: string, init?: RequestInit) =>
	fetch(`${env("GES_CLOUD_GITLAB_SERVER_URL")}/api/v4/${path}`, {
		...init,
		headers: { "PRIVATE-TOKEN": env("GES_CLOUD_GITLAB_ADMIN_TOKEN") },
	});

const createRunGroup = async () => {
	const parent = parentGroup();
	const gitlab = await adminApi();
	const group = await gitlab.getGroup(parent);
	if (!group) throw new Error(`GitLab group ${parent} not found`);
	const name = newRunGroupName();
	await gitlab.createGroup(name, name, group.id);
	console.log(`${parent}/${name}`);
};

const provisionOrganization = async () => {
	const config = seedConfigFromEnv();
	const namespace = new GesCloudGitLabNamespace(env("GES_CLOUD_GITLAB_ROOT_GROUP"));
	const creator = new GitLabOrgTokenCreationUseCase(
		await adminApi(),
		new WorkspaceToolsProjectCreator(adminApi, namespace),
		namespace,
		stderrLogger,
	);
	const { token, expiresAt, toolsRepository } = await creator.createTokenForGesCloudOrganization(
		config.organizationId,
		config.workspaceId,
	);
	// The sign-up tolerates a failed tools project and retries it later, a prepared account must be complete from the start.
	if (toolsRepository !== config.toolsRepository)
		throw new Error(
			`Tools repository of the prepared organization is ${toolsRepository}, not ${config.toolsRepository}`,
		);
	if (!token) throw new Error("GitLab issued no token for the prepared organization");

	const secrets = await new GesCloudVaultSecretsStorageFactory(envProxy, namespace, stderrLogger).getStorage();
	await secrets.setOrganizationSecret(config.organizationId, {
		GIT_SERVER_TOKEN: token,
		GIT_SERVER_TOKEN_EXPIRES_AT: expiresAt,
	});
};

const deleteRunGroup = async (path: string) => {
	const name = path.slice(parentGroup().length + 1);
	if (!path.startsWith(`${parentGroup()}/`) || !RUN_GROUP_PATTERN.test(name))
		throw new Error(`${path} is not a group of a GES Cloud e2e run`);
	const response = await gitlabRequest(`groups/${encodeURIComponent(path)}`, { method: "DELETE" });
	if (!response.ok && response.status !== 404)
		throw new Error(`Cannot delete GitLab group ${path}: ${response.status}`);
};

const listRunGroups = async (): Promise<string[]> => {
	const parent = encodeURIComponent(parentGroup());
	const names: string[] = [];
	for (let page = 1; ; page++) {
		const response = await gitlabRequest(
			`groups/${parent}/subgroups?search=run-&per_page=${SUBGROUPS_PAGE_SIZE}&page=${page}`,
		);
		if (!response.ok) throw new Error(`Cannot list groups of ${parentGroup()}: ${response.status}`);
		const groups = (await response.json()) as { path: string }[];
		names.push(...groups.map((group) => group.path));
		if (groups.length < SUBGROUPS_PAGE_SIZE) return names;
	}
};

const sweep = async () => {
	const maxAgeHours = Number(env.optional("GES_E2E_GITLAB_MAX_AGE_HOURS") ?? 6);
	const cutoffSeconds = Date.now() / 1000 - maxAgeHours * 3600;
	for (const name of await listRunGroups()) {
		const createdAt = Number(RUN_GROUP_PATTERN.exec(name)?.[1]);
		if (!createdAt || createdAt > cutoffSeconds) continue;
		await deleteRunGroup(`${parentGroup()}/${name}`);
		console.error(`deleted stale ${name}`);
	}
};

const [command, path] = process.argv.slice(2);
if (command === "create") await createRunGroup();
else if (command === "provision") await provisionOrganization();
else if (command === "delete" && path) await deleteRunGroup(path);
else if (command === "sweep") await sweep();
else throw new Error("usage: ges-cloud-gitlab.ts create | provision | delete <path> | sweep");
