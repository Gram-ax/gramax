/**
 * @jest-environment node
 */

import type { CommandTree } from "@app/commands";
import {
	callAsPortal,
	createSandbox,
	docRoot,
	PortalContext,
	PortalUser,
	resetServerApp,
	startServerApp,
} from "@app/test/serverAccess";
import type Application from "@app/types/Application";
import type { Command } from "@app/types/Command";
import type Query from "@core/Api/Query";
import type User from "@ext/security/logic/User/User";
import { execSync } from "child_process";
import { writeFileSync } from "fs";
import { join } from "path";

const FIRST = "the first private text";
const SECOND = "the second private text";

const privateMd = (text: string) => `---\ntitle: Private\nprivate:\n  - staff\n---\n\n${text}\n`;

// The history panel, publish, merge requests and the article diff are editor-only, yet their commands hand out any
// commit of a catalog to whoever reads it: texts the portal no longer shows, and who wrote them and when.
describe("the history of a catalog on DocPortal", () => {
	let sandbox: ReturnType<typeof createSandbox>;
	let app: Application;
	let commands: CommandTree;
	let first: string;
	let second: string;

	// Reads everything in catalog A.
	let reader: PortalUser;
	// A member of group hr, which A lets in next to staff. The article below names staff only.
	let groupReader: PortalUser;

	const git = (args: string) =>
		execSync(`git ${args}`, { cwd: join(sandbox.root, "A"), stdio: "pipe" })
			.toString()
			.trim();
	const commit = (message: string) => git(`-c user.name=test -c user.email=test@test.com commit -q -a -m ${message}`);

	// biome-ignore lint/suspicious/noExplicitAny: commands of every shape
	type AnyCommand = Command<any, any>;
	type Shown = {
		content?: string;
		baseline?: { content?: string };
		revision?: { content?: string };
		data?: { name?: string; summary?: string }[];
		authors?: { name?: string }[];
		status?: string;
	};
	type Request = {
		command: () => AnyCommand;
		query: () => Query;
		body?: () => unknown;
		leaks: (result?: Shown) => boolean;
	};

	const requests: Record<string, Request> = {
		getDiffItemContent: {
			command: () => commands.versionControl.diff.getDiffItemContent,
			query: () => ({
				catalogName: "A",
				scope: JSON.stringify({ commit: first }),
				filePath: "private.md",
				isResource: "true",
			}),
			leaks: (result) => !!result?.content?.includes(FIRST),
		},
		getArticleDiff: {
			command: () => commands.versionControl.diff.getArticleDiff,
			query: () => ({ catalogName: "A", articlePath: "A/private.md", scope: `commit-${second}` }),
			leaks: (result) =>
				!!result?.baseline?.content?.includes(FIRST) && !!result?.revision?.content?.includes(SECOND),
		},
		getDiffTree: {
			command: () => commands.versionControl.diff.getDiffTree,
			query: () => ({
				catalogName: "A",
				oldScope: JSON.stringify({ commit: first }),
				newScope: JSON.stringify({ commit: second }),
			}),
			leaks: (result) => !!result?.data?.some((item) => item.name === "Private"),
		},
		getRevisions: {
			command: () => commands.versionControl.revision.getRevisions,
			query: () => ({ catalogName: "A" }),
			body: () => ({ authors: null, beforeDate: null, afterDate: null, pathspecs: null }),
			leaks: (result) => !!result?.data?.some((revision) => revision.summary === "first"),
		},
		getRevisionPathname: {
			command: () => commands.versionControl.revision.getRevisionPathname,
			query: () => ({ catalogName: "A", articlePath: "A/private.md", commitOid: first }),
			leaks: (result) => !!result,
		},
		getCommitAuthors: {
			command: () => commands.versionControl.getCommitAuthors,
			query: () => ({ catalogName: "A" }),
			leaks: (result) => Array.isArray(result) && result.some((author) => author.name === "test"),
		},
		getCommitRange: {
			command: () => commands.versionControl.getCommitRange,
			query: () => ({ catalogName: "A" }),
			leaks: (result) => !!result && Object.keys(result).length > 0,
		},
		fileStatus: {
			command: () => commands.versionControl.fileStatus,
			query: () => ({ catalogName: "A", articlePath: "A/private.md" }),
			leaks: (result) => !!result?.status,
		},
	};

	beforeAll(async () => {
		sandbox = createSandbox({
			"A/.doc-root.yaml": docRoot("A", "private:\n  - staff\n  - hr"),
			"A/private.md": privateMd(FIRST),
		});
		git("init -q -b master");
		git("add -A");
		commit("first");
		first = git("rev-parse HEAD");
		writeFileSync(join(sandbox.root, "A/private.md"), privateMd(SECOND));
		commit("second");
		second = git("rev-parse HEAD");

		({ app, commands } = await startServerApp(sandbox.root));
		reader = new PortalUser({ catalogs: { A: ["ReadCatalogContent"] } });
		groupReader = new PortalUser({ catalogs: { A: ["hr"] } });
	});

	afterAll(() => {
		resetServerApp();
		sandbox.dispose();
	});

	const asked = async (name: string, user: User) => {
		const { command, query, body } = requests[name];
		return callAsPortal(app, commands, command(), user, query(), body?.());
	};

	test.each(Object.keys(requests))("%s has history to give: asked directly, it returns it", async (name) => {
		const { command, query, body, leaks } = requests[name];
		const ctx = new PortalContext({ user: reader });

		expect(leaks(await command().do(command().params(ctx, query(), body?.())))).toBe(true);
	});

	test.each(Object.keys(requests))("%s gives a reader of the catalog nothing", async (name) => {
		const response = await asked(name, reader);

		expect(response.status).toBe(403);
		expect(response.result).toBeUndefined();
	});

	test.each(Object.keys(requests))("%s gives a reader of group hr nothing of the article for staff", async (name) => {
		const response = await asked(name, groupReader);

		expect(response.status).toBe(403);
		expect(response.result).toBeUndefined();
	});

	test.each(Object.keys(requests))("%s asks a visitor who is not signed in to sign in", async (name) => {
		const visitor = new PortalUser({ signedIn: false, catalogs: { A: ["ReadCatalogContent"] } });
		const response = await asked(name, visitor);

		expect(response.status).toBe(401);
		expect(response.result).toBeUndefined();
	});
});
