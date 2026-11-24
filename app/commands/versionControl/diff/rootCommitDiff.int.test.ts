/**
 * @jest-environment node
 */

import type { CommandTree } from "@app/commands";
import {
	articleMd,
	createSandbox,
	docRoot,
	PortalContext,
	resetServerApp,
	startServerApp,
} from "@app/test/serverAccess";
import type Application from "@app/types/Application";
import { GitVersion } from "@ext/git/core/model/GitVersion";
import { execSync } from "child_process";
import { join } from "path";

// The first commit of a catalog has no parent: its diff must not ask git for a commit that does not exist.
describe("the diff of the first commit", () => {
	let sandbox: ReturnType<typeof createSandbox>;
	let app: Application;
	let commands: CommandTree;
	let root: string;

	const git = (args: string) =>
		execSync(`git ${args}`, { cwd: join(sandbox.root, "A"), stdio: "pipe" })
			.toString()
			.trim();

	beforeAll(async () => {
		sandbox = createSandbox({
			"A/.doc-root.yaml": docRoot("A"),
			"A/article.md": articleMd("Article", "the first text"),
		});
		git("init -q -b master");
		git("add -A");
		git("-c user.name=test -c user.email=test@test.com commit -q -m first");
		root = git("rev-parse HEAD");

		({ app, commands } = await startServerApp(sandbox.root));
	});

	afterAll(() => {
		resetServerApp();
		sandbox.dispose();
	});

	test("its parent is reported as missing, not as a commit", async () => {
		const catalog = await app.wm.current().getContextlessCatalog("A");

		expect(await catalog.repo.gvc.getParentCommitHash(new GitVersion(root))).toBeNull();
	});

	test("the article diff from the history shows the commit with nothing before it", async () => {
		const ctx = new PortalContext();
		const diff = await commands.versionControl.diff.getArticleDiff.do(
			commands.versionControl.diff.getArticleDiff.params(
				ctx,
				{
					catalogName: "A",
					articlePath: "A/article.md",
					scope: `commit-${root}`,
				},
				undefined,
			),
		);

		expect(diff.revision?.content).toContain("the first text");
		expect(diff.baseline).toBeNull();
	});
});
