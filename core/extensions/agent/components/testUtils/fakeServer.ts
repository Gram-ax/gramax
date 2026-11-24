export type ServedRequest = { path: string; query: Record<string, string>; body: unknown };

export type Route = (request: ServedRequest) => unknown;

const bodyOf = (init?: RequestInit): unknown => {
	if (typeof init?.body !== "string") return undefined;
	try {
		return JSON.parse(init.body);
	} catch {
		return init.body;
	}
};

const answer = (status: number, value: unknown) => ({
	ok: status < 400,
	status,
	json: async () => value,
	text: async () => (typeof value === "string" ? value : JSON.stringify(value)),
});

/** The app's HTTP boundary: every request the code under test makes lands here, and one without a route is told. */
export const serve = (routes: Record<string, Route>) => {
	const requests: ServedRequest[] = [];
	const unrouted: string[] = [];

	global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = new URL(String(input), "http://localhost");
		const request = { path: url.pathname, query: Object.fromEntries(url.searchParams), body: bodyOf(init) };
		const route = routes[url.pathname];
		if (!route) {
			unrouted.push(`${url.pathname}${url.search}`);
			return answer(500, {});
		}
		requests.push(request);
		return answer(200, route(request));
	}) as unknown as typeof fetch;

	return { requests, unrouted, to: (path: string) => requests.filter((request) => request.path === path) };
};

export type FakeServer = ReturnType<typeof serve>;
