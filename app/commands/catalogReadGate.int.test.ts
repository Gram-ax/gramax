/**
 * @jest-environment node
 */

import type { CommandTree } from "@app/commands";
import {
	articleMd,
	callAsPortal,
	createSandbox,
	docRoot,
	PortalUser,
	resetServerApp,
	startServerApp,
} from "@app/test/serverAccess";
import type Application from "@app/types/Application";
import { Command } from "@app/types/Command";
import type ApiRequest from "@core/Api/ApiRequest";
import { CatalogReadMiddleware } from "@core/Api/middleware/CatalogReadMiddleware";
import type User from "@ext/security/logic/User/User";

// biome-ignore lint/suspicious/noExplicitAny: commands of every shape
type AnyCommand = Command<any, unknown>;

const commandsOf = (tree: object): AnyCommand[] =>
	Object.values(tree).flatMap((value) => {
		if (value instanceof Command) return [value];
		return value && typeof value === "object" ? commandsOf(value) : [];
	});

describe("the catalog read gate on DocPortal", () => {
	let sandbox: ReturnType<typeof createSandbox>;
	let app: Application;
	let commands: CommandTree;
	let all: AnyCommand[];

	// Signed in with read on A; B is closed to them.
	const reader = new PortalUser({ catalogs: { A: ["ReadCatalogContent"] } });
	// Not signed in; GES lets anonymous visitors read A.
	const visitor = new PortalUser({ signedIn: false, catalogs: { A: ["ReadCatalogContent"] } });

	/** Whether the request got past every middleware to the command's `params` and `do`. */
	const reaches = async (command: AnyCommand, user: User, query: ApiRequest["query"]) => {
		const params = jest.spyOn(command, "params").mockReturnValue({});
		const run = jest.spyOn(command, "do").mockResolvedValue(undefined);
		try {
			await callAsPortal(app, commands, command, user, query, query);
			return params.mock.calls.length > 0 || run.mock.calls.length > 0;
		} finally {
			params.mockRestore();
			run.mockRestore();
		}
	};

	/** Whether the catalog read gate itself refused the request. */
	const gateRefuses = async (command: AnyCommand, user: User, query: ApiRequest["query"]) => {
		const refuse = jest.spyOn(CatalogReadMiddleware.prototype as never, "_refuse");
		try {
			await reaches(command, user, query);
			return refuse.mock.calls.length > 0;
		} finally {
			refuse.mockRestore();
		}
	};

	beforeAll(async () => {
		sandbox = createSandbox({
			"A/.doc-root.yaml": docRoot("A"),
			"A/article.md": articleMd("A article"),
			"B/.doc-root.yaml": docRoot("B"),
			"B/secret.md": articleMd("B secret"),
		});
		({ app, commands } = await startServerApp(sandbox.root));
		all = commandsOf(commands);
	});

	afterAll(() => {
		resetServerApp();
		sandbox.dispose();
	});

	test("guards every command of the tree, right before it runs", () => {
		const unguarded = all.filter((command) => !(command.middlewares.at(-1) instanceof CatalogReadMiddleware));

		expect(all.length).toBeGreaterThan(200);
		expect(unguarded.map((command) => command.path)).toEqual([]);
	});

	test("no command lets a user reach catalog B without read on it", async () => {
		const reached: string[] = [];
		for (const command of all) {
			if (await reaches(command, reader, { catalogName: "B", articlePath: "B/secret.md" }))
				reached.push(command.path);
		}

		expect(reached).toEqual([]);
	});

	test("a reader of catalog A reaches most commands, so the checks below test something", async () => {
		let reached = 0;
		for (const command of all) {
			if (await reaches(command, reader, { catalogName: "A", articlePath: "A/article.md" })) reached++;
		}

		expect(reached).toBeGreaterThanOrEqual(100);
	});

	test("no command refuses a reader of catalog A at the gate", async () => {
		const refused: string[] = [];
		for (const command of all) {
			if (await gateRefuses(command, reader, { catalogName: "A", articlePath: "A/article.md" }))
				refused.push(command.path);
		}

		expect(refused).toEqual([]);
	});

	test("no command refuses an anonymous visitor allowed to read catalog A at the gate", async () => {
		const refused: string[] = [];
		for (const command of all) {
			if (await gateRefuses(command, visitor, { catalogName: "A", articlePath: "A/article.md" }))
				refused.push(command.path);
		}

		expect(refused).toEqual([]);
	});

	test("a reader and an anonymous visitor allowed to read A still read it", async () => {
		const query = { catalogName: "A", fullResourcePath: "article.md" };

		expect(await reaches(commands.article.resource.getByPath, reader, query)).toBe(true);
		expect(await reaches(commands.article.resource.getByPath, visitor, query)).toBe(true);
	});

	test("an anonymous visitor without read on B is asked to sign in", async () => {
		const stranger = new PortalUser({ signedIn: false });
		const response = await callAsPortal(app, commands, commands.article.resource.getByPath, stranger, {
			catalogName: "B",
			fullResourcePath: "secret.md",
		});

		expect(response.status).toBe(401);
	});

	test.each([
		["with its name as a path", { catalogName: "B/secret.md" }],
		["with its name encoded", { oldCatalogName: "%42" }],
		["with its name padded", { oldCatalogName: " B " }],
		["with a version of it", { catalogName: "B:v1" }],
		["among other names", { catalogName: ["A", "B"] }],
	])("a request naming catalog B %s is refused", async (_, query) => {
		const reached: string[] = [];
		for (const command of all) if (await reaches(command, reader, query)) reached.push(command.path);

		expect(reached).toEqual([]);
	});

	test("a request naming catalog B in its body is refused too", async () => {
		const command = commands.article.resource.getByPath;
		const run = jest.spyOn(command, "do").mockResolvedValue(undefined);
		const response = await callAsPortal(app, commands, command, reader, {}, { catalogName: "B" });
		const reached = run.mock.calls.length > 0;
		run.mockRestore();

		expect(reached).toBe(false);
		expect(response.status).toBe(403);
	});
});
