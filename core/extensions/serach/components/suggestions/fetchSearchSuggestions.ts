import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";

export type FetchSearchSuggestions = (text: string, signal: AbortSignal) => Promise<string[]>;

/**
 * Queries colleagues searched and opened an article by, asked through the portal server, which knows the GES session
 * of the user. Never throws: a suggestion is not worth an error on the screen, so whatever goes wrong — no GES, no
 * session, no metrics module — is an empty list.
 */
export const createFetchSearchSuggestions =
	(apiUrlCreator: ApiUrlCreator): FetchSearchSuggestions =>
	async (text, signal) => {
		try {
			const response = await fetch(
				apiUrlCreator.getSearchMetrics("getSearchSuggestions", { q: text }).toString(),
				{
					signal,
				},
			);
			if (!response.ok) return [];
			const body = (await response.json()) as { suggestions?: { query?: unknown }[] };
			return (body.suggestions ?? []).map((s) => s.query).filter((q): q is string => typeof q === "string");
		} catch {
			return [];
		}
	};
