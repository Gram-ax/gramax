import type { ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import { CatalogStoreProvider } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import type { Decorator } from "@storybook/react-vite";
import { Dialog } from "@ui-kit/Dialog";
import { type ReactNode, useEffect, useRef } from "react";

type ErrorSeed = {
	/** `null` is real: `MergeRequestCommands` throws with no message. */
	message: string | null;
	title?: string;
	cause?: Error;
	props?: Record<string, unknown>;
	isWarning?: boolean;
	icon?: string;
};

export const makeError = ({ cause, icon, isWarning, message, props, title }: ErrorSeed) =>
	new DefaultError(message, cause, props, isWarning, title, icon);

/** Default frames are the command layer: most dialogs with a stack are the unhandled fallback. */
export const makeCause = (name: string, message: string, frames?: string[]) => {
	const error = new Error(message);
	error.name = name;
	error.stack = [
		`${name}: ${message}`,
		...(frames ?? [
			"    at Command.do (app/types/Command.ts:44:16)",
			"    at async handler (core/logic/Api/Router.ts:71:5)",
			"    at async MainMiddleware.Middleware (core/logic/Api/middleware/MainMiddleware.ts:26:4)",
		]),
	].join("\n");
	return error;
};

type HttpCauseSeed = {
	method: string;
	url: string;
	status: number;
	statusText: string;
	/** Caller frame of `httpCause`. */
	at: string;
};

export const makeHttpCause = ({ at, method, status, statusText, url }: HttpCauseSeed) => {
	const error = new Error(`${status} ${statusText}`);
	// Named after construction, like `httpCause`, so the stack header stays `Error: <status>`.
	error.name = `${method} ${url}`;
	error.stack = [
		`Error: ${error.message}`,
		"    at httpCause (core/extensions/errorHandlers/logic/httpCause.ts:18:16)",
		`    at ${at}`,
	].join("\n");
	return error;
};

type GitCauseSeed = {
	/** libgit2 entry point, e.g. `git_clone`. */
	command: string;
	subset: number;
	class: number;
	code: number;
	message: string;
	/** `rustcall` runs `redactCreds` before serialising, so `creds` belongs here as `<redacted>`. */
	args: Record<string, unknown>;
};

/** Stack is rewritten: one created inside a story points at the story file. */
export const makeLibGit2Cause = ({ args, class: klass, code, command, message, subset }: GitCauseSeed) => {
	const name = `git (${command}, ${subset}, ${klass}, ${code})`;
	const error = new LibGit2Error(name, `${message}\nArgs:${JSON.stringify(args, null, 4)}`, subset, klass, code);
	error.stack = [
		`${name}: ${message}`,
		"    at rustCall (app/resolveModule/rustcall/tauri.ts:106:23)",
		"    at async LibGit2Commands.<anonymous> (core/extensions/git/core/GitCommands/LibGit2Commands.ts:78:3)",
		"    at async GitCommands.<anonymous> (core/extensions/git/core/GitCommands/GitCommands.ts:324:9)",
	].join("\n");
	return error;
};

/**
 * In the app `ErrorModal` mounts inside `CatalogStoreProvider`, and some dialogs offer their
 * action only for the catalog that failed. Matches the fixtures' `repositoryPath`.
 */
export const CATALOG_NAME = "gramax-docs";

/** One object per run: the provider writes `data` to the store on every new reference. */
const CATALOG_PROPS = { name: CATALOG_NAME } as ClientCatalogProps;

export const DialogShell = ({ children }: { children: ReactNode }) => (
	<CatalogStoreProvider data={CATALOG_PROPS}>
		<Dialog open>{children}</Dialog>
	</CatalogStoreProvider>
);

/** `ErrorDialog` renders its own `DialogContent`, so only the open `Dialog` is supplied. */
export const withDialog: Decorator = (Story) => (
	<DialogShell>
		<Story />
	</DialogShell>
);

/** What a command answers, by its path after `/api/`: `workspaceTools/getState`. `undefined` leaves the request to the network. */
export type ApiRoutes = Record<string, (query: URLSearchParams) => unknown>;

/**
 * Storybook has no server, and its build resolves the portal's frontend modules, whose requests go through
 * `fetch`: the routes answer them. Patched during render, not in an effect: child effects run before the
 * caller's, and they fetch first.
 */
export const useApi = (routes: ApiRoutes) => {
	const original = useRef(window.fetch).current;
	window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
		const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
		const url = new URL(href, window.location.origin);
		const at = url.pathname.indexOf("/api/");
		const answer = at < 0 ? undefined : routes[url.pathname.slice(at + "/api/".length)]?.(url.searchParams);
		if (answer === undefined) return original(input, init);
		return Promise.resolve(
			new Response(JSON.stringify(answer), { headers: { "content-type": "application/json" } }),
		);
	}) as typeof window.fetch;

	useEffect(
		() => () => {
			window.fetch = original;
		},
		[original],
	);
};

export const withApi =
	(routes: ApiRoutes): Decorator =>
	(Story) => {
		useApi(routes);
		return <Story />;
	};
