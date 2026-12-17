/** @jest-environment node */
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import { gitBlobOid } from "@ext/enterprise/notifications/broadcast/gitBlobOid";
import { resolveBroadcast } from "@ext/enterprise/notifications/broadcast/resolveBroadcast";
import GitCommands from "@ext/git/core/GitCommands/GitCommands";

let mockCatalog: object;
let mockMainBranch: string;
jest.mock("@ext/enterprise/notifications/logic/catalogOf", () => ({
	catalogOf: async () => ({ catalog: mockCatalog, resourceId: "demo/catalog" }),
}));
jest.mock("@ext/enterprise/notifications/getResourceConfig", () => ({
	getResourceConfig: async () => ({ mainBranch: mockMainBranch }),
}));
jest.mock("@ext/enterprise/utils/getGesUserToken", () => ({ getGesUserToken: () => "token" }));

test.each([
	["master", false],
	["release/docs", false],
	["master", true],
] as const)(
	"collects the working tree hash for comparison by GES on %s with local edits=%s",
	async (mainBranch, edited) => {
		mockMainBranch = mainBranch;
		const root = await mkdtemp(join(tmpdir(), "gramax-broadcast-"));
		try {
			const runGit = (...args: string[]) => execFileSync("git", args, { cwd: root, stdio: "pipe" });
			runGit("init", `--initial-branch=${mainBranch}`);
			const content = "# Published article\n";
			await writeFile(join(root, "article.md"), content);
			runGit("add", "article.md");
			runGit("-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-m", "Published");
			runGit("update-ref", `refs/remotes/origin/${mainBranch}`, "HEAD");
			if (edited) await writeFile(join(root, "article.md"), "# Unpublished changes\n");
			const fp = new DiskFileProvider(root);
			const git = new GitCommands(fp, new Path("."));
			mockCatalog = {
				props: { title: "Catalog" },
				repo: {
					gvc: {
						getPath: () => new Path("."),
						getCurrentBranch: () => git.getCurrentBranch(),
						getHeadCommit: (ref: string) => git.getHeadCommit(ref),
					},
				},
				findItemByItemRef: (ref: object) => ({
					ref,
					getTitle: () => "Article",
					getFileName: () => "article.md",
				}),
				getRepositoryRelativePath: () => new Path("article.md"),
			};
			const app = {
				wm: {
					current: () => ({
						getFileProvider: () => fp,
						config: async () => ({ enterprise: { gesUrl: "https://ges" } }),
						path: () => root,
					}),
				},
				rp: { getSourceDatas: () => [] },
			} as unknown as Application;
			const resolved = await resolveBroadcast(app, {} as Context, {
				catalogName: "catalog",
				groups: [],
				articles: ["article.md"],
			});
			expect(resolved?.draft.mainBranch).toBe(mainBranch);
			expect(resolved?.draft.articles).toEqual([
				{
					path: "article.md",
					title: "Article",
					version: await gitBlobOid(Buffer.from(edited ? "# Unpublished changes\n" : content)),
				},
			]);
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	},
	15_000,
);
