import globalTeardown from "./global-teardown";

const originalFetch = globalThis.fetch;
const originalEnv = {
	GX_E2E_GIT_HOST: process.env.GX_E2E_GIT_HOST,
	GX_E2E_GIT_TOKEN: process.env.GX_E2E_GIT_TOKEN,
	GX_E2E_GIT_TEMP_GROUP: process.env.GX_E2E_GIT_TEMP_GROUP,
	GX_E2E_RUN_ID: process.env.GX_E2E_RUN_ID,
};

afterEach(() => {
	globalThis.fetch = originalFetch;
	for (const [key, value] of Object.entries(originalEnv)) {
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	}
});

test("teardown searches for this run and deletes only its direct projects", async () => {
	process.env.GX_E2E_GIT_HOST = "gitlab.example.test";
	process.env.GX_E2E_GIT_TOKEN = "test-token";
	process.env.GX_E2E_GIT_TEMP_GROUP = "gx/test/temp";
	process.env.GX_E2E_RUN_ID = "123-456";

	const requests: { url: URL; method: string }[] = [];
	const path = "gx/test/temp/e2e-123-456-w0-1";
	const markedPath = `${path}-deletion_scheduled-1`;
	let marked = false;
	globalThis.fetch = (async (input, init) => {
		const url = new URL(String(input));
		const method = init?.method ?? "GET";
		requests.push({ url, method });
		let response: unknown;
		if (url.pathname.includes("/groups/"))
			response = [
				{ id: 1, name: "e2e-123-456-w0-1", path_with_namespace: path },
				{ id: 2, name: "e2e-123-456-w0-2", path_with_namespace: "gx/test/temp/child/e2e-123-456-w0-2" },
				{ id: 3, name: "e2e-999-888-w0-1", path_with_namespace: "gx/test/temp/e2e-999-888-w0-1" },
			];
		else if (method === "GET")
			response = {
				id: 1,
				path_with_namespace: marked ? markedPath : path,
				marked_for_deletion_on: marked ? "2026-10-26" : null,
			};
		else if (method === "DELETE" && !marked) marked = true;
		return {
			ok: true,
			status: method === "DELETE" ? 202 : 200,
			json: async () => response,
			text: async () => "",
		} as Response;
	}) as typeof fetch;

	await globalTeardown();

	const list = requests.find(({ method }) => method === "GET")?.url;
	expect(list?.searchParams.get("search")).toBe("e2e-123-456-");
	expect(
		requests.filter(({ method }) => method === "DELETE").map(({ url }) => `${url.pathname}${url.search}`),
	).toEqual([
		"/api/v4/projects/1",
		`/api/v4/projects/1?permanently_remove=true&full_path=${encodeURIComponent(markedPath)}`,
	]);
});
