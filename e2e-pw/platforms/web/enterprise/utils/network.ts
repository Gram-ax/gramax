import type { BrowserContext, Response, Route } from "@playwright/test";

/** Every git request for the tools repository, from the page and from the wasm worker alike. */
export const toolsGitUrl = (repository: string): RegExp => new RegExp(`/${repository.replaceAll("/", "\\/")}\\.git/`);

export const WORKSPACE_CONFIG_URL = /\/enterprise\/config\/get-workspace-config/;

export type Gate = { reached: Promise<void>; release: () => Promise<void> };

/**
 * Holds matching requests until released: a clone that has started and cannot finish, for as long
 * as the spec needs to look at what the app shows meanwhile.
 */
export const holdRequests = async (context: BrowserContext, url: RegExp): Promise<Gate> => {
	let open: () => void = () => {};
	const opened = new Promise<void>((resolve) => {
		open = resolve;
	});
	let hit: () => void = () => {};
	const reached = new Promise<void>((resolve) => {
		hit = resolve;
	});

	const handler = async (route: Route) => {
		hit();
		await opened;
		await route.continue().catch(() => {});
	};
	await context.route(url, handler);

	return {
		reached,
		release: async () => {
			open();
			await context.unroute(url, handler);
		},
	};
};

/**
 * Fails matching requests at the network level, as an unreachable server would. Web workers already running are not
 * intercepted, and git runs in them: load the page again after this for git to meet the refusal.
 */
export const refuseRequests = async (context: BrowserContext, url: RegExp): Promise<() => Promise<void>> => {
	const handler = (route: Route) => route.abort("connectionrefused");
	await context.route(url, handler);
	return () => context.unroute(url, handler);
};

/** Status codes of the responses matching `url`, in the order they arrived. */
export const recordResponses = (context: BrowserContext, url: RegExp) => {
	const statuses: number[] = [];
	const listener = (response: Response) => {
		if (url.test(response.url())) statuses.push(response.status());
	};
	context.on("response", listener);
	return { statuses, stop: () => context.off("response", listener) };
};
