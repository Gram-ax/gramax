import type Application from "@app/types/Application";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import AppTrash from "@core/Resource/AppTrash";
import type { ToolExecutionContext } from "@ext/agent/mcp/tool";
import { runGitDiscard } from "@ext/agent/mcp/tools/gitDiscard";
import fs from "fs";
import os from "os";
import path from "path";

describe("The agent's discard", () => {
	let root: string;

	beforeEach(() => {
		root = fs.mkdtempSync(path.join(os.tmpdir(), "agent-discard-"));
		fs.mkdirSync(path.join(root, "docs"));
		fs.writeFileSync(path.join(root, "docs", "pic.png"), "never published");
	});

	afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

	test("leaves what was never published in the trash, as the publish panel does", async () => {
		const fp = new DiskFileProvider(root);
		const trash = new AppTrash(fp);
		const gvc = { discard: async () => fs.rmSync(path.join(root, "docs", "pic.png")) };
		const workspace = {
			getContextlessCatalog: async () => ({ name: "docs", basePath: new Path("docs"), repo: { gvc } }),
			getFileProvider: () => fp,
			refreshCatalog: async () => undefined,
		};
		const app = { wm: { current: () => workspace }, appTrash: trash } as unknown as Application;

		const result = await runGitDiscard({
			app,
			input: { catalogName: "docs", filePaths: ["pic.png"] },
		} as ToolExecutionContext);

		expect(result.ok).toBe(true);
		const kept = await trash.deletedSince("docs", new Path("pic.png"), 0);
		expect(kept?.content?.toString()).toBe("never published");
	});
});
