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
import { execSync } from "child_process";
import { join } from "path";

// The branch panel asks for the local changes first and switches the branch after that.
describe("switching the branch on DocPortal", () => {
	let sandbox: ReturnType<typeof createSandbox>;
	let app: Application;
	let commands: CommandTree;
	let reader: PortalUser;

	const git = (args: string) => execSync(`git ${args}`, { cwd: join(sandbox.root, "A"), stdio: "pipe" });

	beforeAll(async () => {
		sandbox = createSandbox({
			"A/.doc-root.yaml": docRoot("A"),
			"A/article.md": articleMd("A article"),
		});
		git("init -q -b main");
		git("add -A");
		git("-c user.name=Committer -c user.email=committer@test.com commit -q -m first");
		git("branch other");

		({ app, commands } = await startServerApp(sandbox.root));
		reader = new PortalUser({ catalogs: { A: ["ReadCatalogContent"] } });
	});

	afterAll(() => {
		resetServerApp();
		sandbox.dispose();
	});

	test("gives a reader the local changes of the catalog", async () => {
		const response = await callAsPortal(app, commands, commands.versionControl.statuses, reader, {
			catalogName: "A",
		});

		expect(app.conf.isReadOnly).toBe(true);
		expect(response.status).toBe(200);
		expect(response.result).toEqual([]);
	});

	test("lets a reader switch the branch", async () => {
		const checkout = jest.spyOn(commands.versionControl.branch.checkout, "do").mockResolvedValue("A/article");

		const response = await callAsPortal(app, commands, commands.versionControl.branch.checkout, reader, {
			catalogName: "A",
			branch: "other",
			articlePath: "A/article.md",
		});

		expect(response.status).toBe(200);
		expect(checkout).toHaveBeenCalledWith(expect.objectContaining({ catalogName: "A", branch: "other" }));
		checkout.mockRestore();
	});
});
