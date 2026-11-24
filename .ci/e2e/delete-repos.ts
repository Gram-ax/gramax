#!/usr/bin/env bun

/**
 * Deletes stale e2e projects that a cancelled run left in the temp group. Playwright teardown
 * already removes what a normal run creates; this collects the rest without touching active runs.
 *
 * The group is the only safety boundary, so it is checked twice: the resolved group must be exactly
 * GX_E2E_GIT_TEMP_GROUP, and every project must sit under it.
 */

import assert from "node:assert";
import { deleteProject, getGroup, listGroupProjects, selectStaleTempProjects } from "../../e2e-pw/utils/gitlab.ts";

const STALE_AGE_MS = 24 * 60 * 60 * 1000;
const DELETE_CONCURRENCY = 3;

const tempGroup = process.env.GX_E2E_GIT_TEMP_GROUP;

assert(process.env.GX_E2E_GIT_HOST, "GX_E2E_GIT_HOST was not provided");
assert(process.env.GX_E2E_GIT_TOKEN, "GX_E2E_GIT_TOKEN was not provided");
assert(tempGroup, "GX_E2E_GIT_TEMP_GROUP was not provided");

const group = await getGroup(tempGroup);
assert(group.full_path === tempGroup, `refusing to clean up: "${tempGroup}" resolved to group "${group.full_path}"`);

const projects = await listGroupProjects(tempGroup);
const targets = selectStaleTempProjects(projects, tempGroup, new Date(Date.now() - STALE_AGE_MS));

if (!targets.length) {
	console.log(`No e2e projects older than 24 hours in ${tempGroup}.`);
	process.exit(0);
}

console.log(`Found ${targets.length} e2e project(s) older than 24 hours in ${tempGroup}.`);

if (process.argv.includes("--dry-run")) {
	for (const p of targets) console.log(`  - ${p.path_with_namespace} (id=${p.id})`);
	console.log("\nDry run - no deletions performed.");
	process.exit(0);
}

let failed = 0;
for (let index = 0; index < targets.length; index += DELETE_CONCURRENCY) {
	await Promise.all(
		targets.slice(index, index + DELETE_CONCURRENCY).map(async (project) => {
			try {
				await deleteProject(project.id);
			} catch (e) {
				failed++;
				console.error(`  FAILED: ${project.path_with_namespace} (id=${project.id}) - ${String(e)}`);
			}
		}),
	);
}

console.log(`Deleted ${targets.length - failed} project(s); ${failed} failed.`);
process.exit(failed ? 1 : 0);
