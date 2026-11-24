/**
 * @jest-environment node
 */

import type { CommandTree } from "@app/commands";
import {
	callAsPortal,
	createSandbox,
	PortalContext,
	PortalUser,
	resetServerApp,
	startServerApp,
} from "@app/test/serverAccess";
import type Application from "@app/types/Application";
import type { Command } from "@app/types/Command";
import type Query from "@core/Api/Query";
import ScopedCatalogs from "@ext/git/core/ScopedCatalogs/ScopedCatalogs";
import type User from "@ext/security/logic/User/User";
import { execSync } from "child_process";
import { rmSync, writeFileSync } from "fs";
import { join } from "path";

const page = (title: string, extra = "") => `---\ntitle: ${title}\n${extra}---\n\n${title} body\n`;

// Only the editors show a catalog at another commit: the publish panel and the diff views wrap their pages in
// ScopedContextWrapper. The commands behind it read any commit of a catalog, and, asked for no commit, an article
// that the page of the portal does not show.
describe("page data of a catalog at a commit on DocPortal", () => {
	let sandbox: ReturnType<typeof createSandbox>;
	let app: Application;
	let commands: CommandTree;
	let first: string;
	let reader: PortalUser;

	const git = (args: string) =>
		execSync(`git ${args}`, { cwd: join(sandbox.root, "A"), stdio: "pipe" })
			.toString()
			.trim();
	const commit = (message: string) => git(`-c user.name=test -c user.email=test@test.com commit -q -a -m ${message}`);

	// biome-ignore lint/suspicious/noExplicitAny: commands of every shape
	type AnyCommand = Command<any, any>;
	type Shown = { articleProps?: { title?: string }; title?: string };
	type Request = { command: () => AnyCommand; query: () => Query; leaks: (result?: Shown) => boolean };

	const requests: Record<string, Request> = {
		"an article that is gone, at the commit that had it": {
			command: () => commands.page.getScopedPageDataByArticleData,
			query: () => ({
				catalogName: "A",
				articlePath: "A/gone.md",
				scope: JSON.stringify({ commit: first }),
			}),
			leaks: (result) => result?.articleProps?.title === "Gone",
		},
		"an article the portal hides, at no commit": {
			command: () => commands.page.getScopedPageDataByArticleData,
			query: () => ({ catalogName: "A", articlePath: "A/hidden.md" }),
			leaks: (result) => result?.articleProps?.title === "Hidden",
		},
		"the properties of the catalog at an earlier commit": {
			command: () => commands.page.getScopedPageDataByCatalog,
			query: () => ({ catalogName: "A", scope: JSON.stringify({ commit: first }) }),
			leaks: (result) => result?.title === "A before the rename",
		},
	};

	beforeAll(async () => {
		// The jest setup stubs a `window` for the node environment that has no storage, which the page reads.
		Object.defineProperty(window, "sessionStorage", {
			value: { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} },
			configurable: true,
		});
		sandbox = createSandbox({
			"A/.doc-root.yaml": "title: A before the rename\nurl: A\n",
			"A/open.md": page("Open"),
			"A/hidden.md": page("Hidden", "hidden: true\n"),
			"A/gone.md": page("Gone"),
		});
		git("init -q -b master");
		git("add -A");
		commit("first");
		first = git("rev-parse HEAD");
		rmSync(join(sandbox.root, "A/gone.md"));
		writeFileSync(join(sandbox.root, "A/.doc-root.yaml"), "title: A\nurl: A\n");
		writeFileSync(join(sandbox.root, "A/open.md"), page("Open", "description: changed\n"));
		commit("second");

		({ app, commands } = await startServerApp(sandbox.root));
		reader = new PortalUser({ catalogs: { A: ["ReadCatalogContent"] } });
	});

	afterAll(() => {
		Reflect.deleteProperty(window, "sessionStorage");
		resetServerApp();
		sandbox.dispose();
	});

	const asked = (name: string, user: User) => {
		const { command, query } = requests[name];
		return callAsPortal(app, commands, command(), user, query());
	};

	test.each(Object.keys(requests))("%s: asked directly, the command returns it", async (name) => {
		const { command, query, leaks } = requests[name];
		const ctx = new PortalContext({ user: reader });

		expect(leaks(await command().do(command().params(ctx, query(), undefined)))).toBe(true);
	});

	test.each(Object.keys(requests))("%s: a reader of the catalog gets a refusal", async (name) => {
		const response = await asked(name, reader);

		expect(response.status).toBe(403);
		expect(response.result).toBeUndefined();
	});

	test.each(Object.keys(requests))("%s: a visitor who is not signed in is asked to sign in", async (name) => {
		const visitor = new PortalUser({ signedIn: false, catalogs: { A: ["ReadCatalogContent"] } });
		const response = await asked(name, visitor);

		expect(response.status).toBe(401);
		expect(response.result).toBeUndefined();
	});

	describe("a refused request for a commit", () => {
		const unknownCommit = "0123456789abcdef0123456789abcdef01234567";

		test("opens no view of the catalog at that commit", async () => {
			const mount = jest.spyOn(ScopedCatalogs.prototype, "getScopedCatalog");
			try {
				const refused: AnyCommand[] = [
					commands.page.getScopedPageDataByCatalog,
					commands.page.getScopedPageDataByArticleData,
				];
				for (const command of refused) {
					const query = {
						catalogName: "A",
						articlePath: "A/open.md",
						scope: JSON.stringify({ commit: unknownCommit }),
					};
					const response = await callAsPortal(app, commands, command, reader, query);

					expect(response.status).toBe(403);
				}

				expect(mount).not.toHaveBeenCalled();
			} finally {
				mount.mockRestore();
			}
		});

		test("does, asked directly: the check above looks at the call that costs memory", async () => {
			const mount = jest.spyOn(ScopedCatalogs.prototype, "getScopedCatalog");
			try {
				const command = commands.page.getScopedPageDataByCatalog;
				const ctx = new PortalContext({ user: reader });
				const query = { catalogName: "A", scope: JSON.stringify({ commit: first }) };

				await command.do(command.params(ctx, query, undefined));

				expect(mount).toHaveBeenCalledTimes(1);
			} finally {
				mount.mockRestore();
			}
		});
	});
});
