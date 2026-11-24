import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import { getGesUserToken } from "@ext/enterprise/utils/getGesUserToken";
import { Command } from "../../types/Command";

const WRITES = ["createSearch", "createSearchResults", "updateSearchClick"] as const;
const SUGGESTIONS = "getSearchSuggestions";
type Endpoint = (typeof WRITES)[number] | typeof SUGGESTIONS;

/** GES that does not answer must not pile up requests of the portal. */
const TIMEOUT_MS = 3000;

const isEndpoint = (value: unknown): value is Endpoint => value === SUGGESTIONS || WRITES.includes(value as never);

/**
 * The search metrics and the suggestions of GES, sent on behalf of the user of the portal. The browser has no GES
 * token (the portal keeps it with the session), so GES would take the email of a request from the browser on trust;
 * through the portal it knows who sent the search and the click. Whatever GES answers badly is an empty answer:
 * metrics and suggestions must never get in the way of the search.
 */
const searchMetrics: Command<
	{ ctx: Context; endpoint: unknown; q?: string; body?: Record<string, unknown> },
	Record<string, unknown>
> = Command.create({
	path: "search/metrics",

	kind: ResponseKind.json,

	flags: ["otel-omit-args"],

	async do({ ctx, endpoint, q, body }) {
		if (!isEndpoint(endpoint)) return {};

		const workspace = this._app.wm.current();
		const gesUrl = (await workspace.config()).enterprise?.gesUrl;
		if (!gesUrl) return {};
		const token = getGesUserToken(ctx, this._app.rp.getSourceDatas(ctx, workspace.path()), gesUrl);
		if (endpoint === SUGGESTIONS && !token) return {};

		const url = `${gesUrl}/enterprise/modules/metrics/${endpoint}`;
		const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
		try {
			const response =
				endpoint === SUGGESTIONS
					? await fetch(`${url}?q=${encodeURIComponent(q ?? "")}`, {
							headers,
							signal: AbortSignal.timeout(TIMEOUT_MS),
						})
					: await fetch(url, {
							method: "POST",
							headers: { ...headers, "Content-Type": "application/json" },
							signal: AbortSignal.timeout(TIMEOUT_MS),
							// The email of the body is not taken on trust: a reader who has not signed in has none.
							body: JSON.stringify({
								...body,
								userEmail: ctx.user.isLogged ? ctx.user.info.mail : undefined,
							}),
						});
			if (!response.ok) return {};
			return response.status === 204 ? {} : ((await response.json()) as Record<string, unknown>);
		} catch {
			return {};
		}
	},

	params(ctx, q, body) {
		return { ctx, endpoint: q.endpoint, q: q.q, body };
	},
});

export default searchMetrics;
