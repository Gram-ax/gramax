export type VideoSource =
	// Also a portal's file its git pulls first: `statusUrl` is then `prepareFile`, and the link does not expire.
	| { kind: "ticket"; url: string; statusUrl: string; expiresAt: number; prepareOnPlay: boolean }
	| { kind: "file"; url: string }
	| { kind: "download" }
	| { kind: "denied" }
	| { kind: "missing" }
	| { kind: "unavailable" };

export const ticketSource = (url: string, expiresAt: number, prepareOnPlay: boolean): VideoSource => ({
	kind: "ticket",
	url,
	statusUrl: `${url}/status`,
	expiresAt,
	prepareOnPlay,
});
