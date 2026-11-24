/**
 * @jest-environment node
 */

import type { CommandTree } from "@app/commands";
import { isServerMode } from "@app/resolveModule/env";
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
import type Query from "@core/Api/Query";
import { execSync } from "child_process";
import { join } from "path";

jest.mock("@app/resolveModule/env", () => {
	const actual = jest.requireActual("@app/resolveModule/env");
	return { ...actual, isServerMode: jest.fn(actual.isServerMode) };
});

// The branch button of the portal shows the name of the branch and nothing else, but it asks for the whole branch.
describe("versionControl/branch/get on DocPortal", () => {
	let sandbox: ReturnType<typeof createSandbox>;
	let app: Application;
	let commands: CommandTree;
	let reader: PortalUser;

	const git = (catalog: string, args: string) =>
		execSync(`git ${args}`, { cwd: join(sandbox.root, catalog), stdio: "pipe" })
			.toString()
			.trim();

	const wholeBranch = (catalogName: string): Query => ({
		catalogName,
		onlyName: "false",
		cached: "false",
		cachedMergeRequests: "false",
	});

	const get = (user: PortalUser, query: Query) =>
		callAsPortal(app, commands, commands.versionControl.branch.get, user, query);

	beforeAll(async () => {
		sandbox = createSandbox({
			"A/.doc-root.yaml": docRoot("A"),
			"A/article.md": articleMd("A article"),
			"B/.doc-root.yaml": docRoot("B"),
			"B/article.md": articleMd("B article"),
		});
		for (const catalog of ["A", "B"]) {
			git(catalog, "init -q -b main");
			git(catalog, "add -A");
			git(catalog, "-c user.name=Committer -c user.email=committer@test.com commit -q -m first");
		}

		({ app, commands } = await startServerApp(sandbox.root));
		reader = new PortalUser({ catalogs: { A: ["ReadCatalogContent"] } });
	});

	afterAll(() => {
		resetServerApp();
		sandbox.dispose();
	});

	test("gives a reader the name of the branch and not who committed last, when, or which commit", async () => {
		const response = await get(reader, wholeBranch("A"));

		expect(response.status).toBe(200);
		expect(response.result).toEqual({ name: "main" });
	});

	test("gives the name when only the name is asked for", async () => {
		const response = await get(reader, { catalogName: "A", onlyName: "true", cached: "true" });

		expect(response.result).toEqual({ name: "main" });
	});

	test("says nothing of a catalog the reader cannot read", async () => {
		const response = await get(reader, wholeBranch("B"));

		expect(response.status).toBe(403);
		expect(response.result).toBeUndefined();
	});

	test("asks a visitor who is not signed in, and may not read the catalog, to sign in", async () => {
		const response = await get(new PortalUser({ signedIn: false }), wholeBranch("A"));

		expect(response.status).toBe(401);
		expect(response.result).toBeUndefined();
	});

	describe("on desktop and web", () => {
		const serverMode = jest.mocked(isServerMode);

		beforeEach(() => serverMode.mockReturnValue(false));
		afterEach(() => serverMode.mockImplementation(jest.requireActual("@app/resolveModule/env").isServerMode));

		test("still gives the whole branch", async () => {
			const response = await get(reader, wholeBranch("A"));

			expect(response.result).toMatchObject({
				name: "main",
				lastCommitAuthor: "Committer",
				lastCommitAuthorMail: "committer@test.com",
				lastCommitOid: git("A", "rev-parse HEAD"),
			});
		});
	});
});
