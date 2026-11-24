import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import type { CatalogRemote } from "@ext/media/logic/lfsRemote";
import { ticketSource, type VideoSource } from "@ext/media/model/VideoSource";
import { MEDIA_ROUTE, type MediaObject } from "@ext/media/stream";

export interface TicketEndpoint {
	url: string;
	fields: Record<string, string>;
}

const hostOf = (url: string): string | null => {
	try {
		return new URL(url).host.toLowerCase();
	} catch {
		return null;
	}
};

const withoutTrailingSlash = (url: string) => url.replace(/\/+$/, "");

export const editorTicketEndpoint = (
	remote: CatalogRemote,
	gesUrl: string | undefined,
	gitProxyUrl: string | null,
): TicketEndpoint | null => {
	if (gesUrl && hostOf(gesUrl) === remote.host)
		return { url: `${withoutTrailingSlash(gesUrl)}${MEDIA_ROUTE}/ticket`, fields: { repo: remote.repo } };
	if (gitProxyUrl)
		return {
			url: `${withoutTrailingSlash(gitProxyUrl)}${MEDIA_ROUTE}/ticket`,
			fields: { host: remote.host, protocol: remote.protocol, repo: remote.repo },
		};
	return null;
};

export const requestVideoTicket = async (
	endpoint: TicketEndpoint,
	source: GitSourceData,
	object: MediaObject,
): Promise<VideoSource> => {
	const failed = (reason: { status: number } | { error: string }): VideoSource => {
		addEvent("ticket-request-failed", Level.Important, { url: endpoint.url, ...reason });
		return { kind: "download" };
	};

	let response: Response;
	try {
		response = await fetch(endpoint.url, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"x-private-token": source.token,
				"x-git-username": source.gitServerUsername || "git",
			},
			body: JSON.stringify({ ...endpoint.fields, ...object }),
		});
	} catch (error) {
		return failed({ error: String(error) });
	}
	if (response.status === 403) return { kind: "denied" };
	if (!response.ok) return failed({ status: response.status });

	const data = (await response.json().catch(() => null)) as {
		url?: unknown;
		expiresAt?: unknown;
		hostMode?: unknown;
	} | null;
	if (typeof data?.url !== "string" || typeof data.expiresAt !== "number")
		return failed({ error: "the answer names no link" });
	return ticketSource(new URL(data.url, endpoint.url).toString(), data.expiresAt, data.hostMode === "full");
};
