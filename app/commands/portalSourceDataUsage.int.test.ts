/**
 * @jest-environment node
 */

import type { CommandTree } from "@app/commands";
import {
	addGitRemote,
	articleMd,
	callAsPortal,
	createSandbox,
	docRoot,
	PortalContext,
	PortalUser,
	resetServerApp,
	startServerApp,
} from "@app/test/serverAccess";
import type Application from "@app/types/Application";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { join } from "path";

const HOST = "gitlab.test";

const source = (): GitSourceData => ({
	sourceType: SourceType.gitLab,
	domain: HOST,
	protocol: "https",
	token: "",
	userName: "reader",
	userEmail: "reader@test.com",
});

// The clone form that a workspace admin sees on an empty portal lists their sources, and asks which catalogs use one
// before it is removed. A reader keeps source data in a cookie of their own and can put any host there.
describe("storage/getSourceDataUsage on DocPortal", () => {
	let sandbox: ReturnType<typeof createSandbox>;
	let app: Application;
	let commands: CommandTree;

	beforeAll(async () => {
		sandbox = createSandbox({
			"A/.doc-root.yaml": docRoot("A"),
			"A/article.md": articleMd("A article"),
			"B/.doc-root.yaml": docRoot("B"),
			"B/article.md": articleMd("B article"),
		});
		addGitRemote(join(sandbox.root, "A"), `https://${HOST}/group/A.git`);
		addGitRemote(join(sandbox.root, "B"), `https://${HOST}/group/B.git`);
		({ app, commands } = await startServerApp(sandbox.root));
	});

	afterAll(() => {
		resetServerApp();
		sandbox.dispose();
	});

	const usage = async (user: PortalUser) => {
		const ctx = new PortalContext({ user });
		app.rp.setSourceData(ctx, source());
		return callAsPortal(
			app,
			commands,
			commands.storage.getSourceDataUsage,
			user,
			{ sourceName: HOST },
			undefined,
			ctx,
		);
	};

	test("lists the catalogs of a source that a reader reads", async () => {
		const response = await usage(new PortalUser({ catalogs: { A: ["ReadCatalogContent"] } }));

		expect(response.result).toContain("A");
	});

	test("does not name a catalog of the source that the reader cannot read", async () => {
		const response = await usage(new PortalUser({ catalogs: { A: ["ReadCatalogContent"] } }));

		expect(response.result).toEqual(["A"]);
	});

	test("names none to a user who reads no catalog", async () => {
		const response = await usage(new PortalUser({}));

		expect(response.result).toEqual([]);
	});

	test("names all of them to the admin of the workspace, whom the clone form is for", async () => {
		const admin = new PortalUser({ workspace: { [app.wm.current().path()]: ["ConfigureWorkspace"] } });
		const response = await usage(admin);

		expect(response.result).toEqual(expect.arrayContaining(["A", "B"]));
	});

	test("asks a visitor who is not signed in to sign in", async () => {
		const response = await usage(new PortalUser({ signedIn: false }));

		expect(response.status).toBe(401);
		expect(response.result).toBeUndefined();
	});
});
