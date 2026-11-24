import { deleteProject, type GitlabProject, selectStaleTempProjects } from "./gitlab";

const originalFetch = globalThis.fetch;
const originalHost = process.env.GX_E2E_GIT_HOST;
const originalToken = process.env.GX_E2E_GIT_TOKEN;

afterEach(() => {
	globalThis.fetch = originalFetch;
	if (originalHost === undefined) delete process.env.GX_E2E_GIT_HOST;
	else process.env.GX_E2E_GIT_HOST = originalHost;
	if (originalToken === undefined) delete process.env.GX_E2E_GIT_TOKEN;
	else process.env.GX_E2E_GIT_TOKEN = originalToken;
});

const project = (id: number, path: string, createdAt: string): GitlabProject => ({
	id,
	name: path.split("/").at(-1)!,
	path_with_namespace: path,
	created_at: createdAt,
});

test("stale cleanup keeps current runs and projects outside the temp group", () => {
	const projects = [
		project(1, "gx/test/temp/e2e-old", "2026-10-25T11:59:59Z"),
		project(2, "gx/test/temp/e2e-active", "2026-10-25T12:00:00Z"),
		project(3, "gx/test/temp/manual", "2026-10-24T00:00:00Z"),
		project(4, "gx/test/temp/child/e2e-nested", "2026-10-24T00:00:00Z"),
		project(5, "gx/test/fixtures/e2e-outside", "2026-10-24T00:00:00Z"),
		project(6, "gx/test/temp/e2e-invalid-date", "invalid"),
	];

	expect(selectStaleTempProjects(projects, "gx/test/temp", new Date("2026-10-25T12:00:00Z"))).toEqual([projects[0]]);
});

test("project deletion marks the project, then permanently removes its renamed path", async () => {
	process.env.GX_E2E_GIT_HOST = "gitlab.example.test";
	process.env.GX_E2E_GIT_TOKEN = "test-token";
	const originalPath = "gx/test/temp/e2e-run-w0-1";
	const markedPath = `${originalPath}-deletion_scheduled-42`;
	const requests: string[] = [];
	let marked = false;

	globalThis.fetch = (async (input, init) => {
		const url = new URL(String(input));
		const method = init?.method ?? "GET";
		requests.push(`${method} ${url.pathname}${url.search}`);
		if (method === "GET")
			return {
				ok: true,
				status: 200,
				json: async () => ({
					id: 42,
					name: marked ? "e2e-run-w0-1-deletion_scheduled-42" : "e2e-run-w0-1",
					path_with_namespace: marked ? markedPath : originalPath,
					marked_for_deletion_on: marked ? "2026-10-26" : null,
				}),
			} as Response;
		if (!marked) marked = true;
		return { ok: true, status: 202 } as Response;
	}) as typeof fetch;

	await deleteProject(42);

	expect(requests).toEqual([
		"GET /api/v4/projects/42",
		"DELETE /api/v4/projects/42",
		"GET /api/v4/projects/42",
		`DELETE /api/v4/projects/42?permanently_remove=true&full_path=${encodeURIComponent(markedPath)}`,
	]);
});

test("project deletion permanently removes an already scheduled project", async () => {
	process.env.GX_E2E_GIT_HOST = "gitlab.example.test";
	process.env.GX_E2E_GIT_TOKEN = "test-token";
	const path = "gx/test/temp/e2e-old-deletion_scheduled-77";
	const requests: string[] = [];
	globalThis.fetch = (async (input, init) => {
		const url = new URL(String(input));
		const method = init?.method ?? "GET";
		requests.push(`${method} ${url.pathname}${url.search}`);
		return {
			ok: true,
			status: method === "DELETE" ? 202 : 200,
			json: async () => ({ id: 77, path_with_namespace: path, marked_for_deletion_on: "2026-10-25" }),
		} as Response;
	}) as typeof fetch;

	await deleteProject(77);

	expect(requests).toEqual([
		"GET /api/v4/projects/77",
		`DELETE /api/v4/projects/77?permanently_remove=true&full_path=${encodeURIComponent(path)}`,
	]);
});
