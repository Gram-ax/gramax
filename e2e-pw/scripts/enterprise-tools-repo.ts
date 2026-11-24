#!/usr/bin/env bun
/**
 * Creates the workspace tools repository of one enterprise run and prints its path, which the GES stand of the run
 * is started with as WORKSPACE_TOOLS_PROJECT_PATH (`.template.e2e-pw-enterprise` in `.ci/tests.yml`).
 *
 * The specs publish to the tools repository. One repository shared by the stands of all pipelines let one run
 * overwrite another's tools mid-test, so the runs had to take turns; a repository of the run's own lets them run side
 * by side. It is created empty, as GES finds a new one, and named with the run's temp prefix, so the Playwright
 * teardown deletes it with the run's other temp repositories.
 */
import { createProject, tempRepoPrefix } from "../utils/gitlab";

const repo = await createProject(`${tempRepoPrefix()}workspace-tools`);
console.log(`${repo.group}/${repo.name}`);
