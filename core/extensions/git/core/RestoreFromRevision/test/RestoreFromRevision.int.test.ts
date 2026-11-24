/**
 * @jest-environment node
 */

import { getConfig } from "@app/config/AppConfig";
import getApp from "@app/node/app";
import TestContext from "@app/test/TestContext";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import ArticleParser from "@core/FileStructue/Article/ArticleParser";
import GitCommands from "@ext/git/core/GitCommands/GitCommands";
import type { GitVersion } from "@ext/git/core/model/GitVersion";
import RestoreFromRevision from "@ext/git/core/RestoreFromRevision/RestoreFromRevision";
import { TEST_GIT_CATALOG_PATH } from "@ext/git/test/testGitCatalogPath";
import t from "@ext/localization/locale/translate";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { existsSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import { TextDecoder, TextEncoder } from "util";

global.TextEncoder = TextEncoder as typeof global.TextEncoder;
global.TextDecoder = TextDecoder as typeof global.TextDecoder;

const user: SourceData = { sourceType: SourceType.gitHub, userEmail: "test-email@email.com", userName: "test user" };

const ARTICLE = "restore/article.md";
const SECTION = "restore/_index.md";
const IMAGE = "restore/picture.png";
const COMMENTS = "restore/article.comments.yaml";
const article = (text: string) => `---\ntitle: Article to return\norder: 1\n---\n\n${text}\n\n![](./picture.png)\n`;
const IMAGE_BEFORE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const IMAGE_AFTER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 9, 9, 9]);

const setup = async () => {
	const { wm, rp, parser, parserContextFactory } = await getApp({ ...getConfig(), isReadOnly: false });
	const ctx = new TestContext();
	const workspace = wm.current();
	const catalog = await workspace.getContextlessCatalog("gitCatalog");
	const fs = workspace.getFileStructure();
	const dfp = new DiskFileProvider(TEST_GIT_CATALOG_PATH);
	const git = new GitCommands(dfp, new Path());
	const restorer = new RestoreFromRevision(
		catalog,
		fs,
		new ArticleParser(ctx, parser, parserContextFactory),
		rp,
		ctx,
	);

	const commit = async (change: () => Promise<void>) => {
		await change();
		await git.add();
		await git.commit("", user);
		await catalog.update();
		return (await git.getHeadCommit()).toString();
	};
	const read = (path: string) => dfp.read(new Path(path));
	const readBuffer = (path: string) => dfp.readAsBinary(new Path(path));
	const exists = (path: string) => dfp.exists(new Path(path));
	const changed = async () => (await catalog.repo.gvc.getChanges("workdir")).map((c) => c.path.value).sort();

	return { catalog, dfp, git, restorer, commit, read, readBuffer, exists, changed };
};

let base: GitVersion;

describe("Returning an article as it was before a change", () => {
	beforeEach(async () => {
		const { dfp, git, commit } = await setup();
		base = await git.getHeadCommit();
		await commit(async () => {
			await dfp.write(new Path(SECTION), "---\ntitle: Section to return\n---\n");
			await dfp.write(new Path(ARTICLE), article("first version"));
			await dfp.write(new Path(IMAGE), IMAGE_BEFORE);
			await dfp.write(new Path(COMMENTS), "comments: []\n");
		});
	});

	afterEach(async () => {
		const { dfp, git, catalog } = await setup();
		await git.reset({ mode: "hard", head: base });
		await dfp.delete(new Path("restore")).catch(() => {});
		await catalog.update();
	});

	test("a deleted section article comes back with its picture, comments and section page", async () => {
		const { dfp, git, commit, restorer, read, readBuffer, changed } = await setup();
		const deletion = await commit(() => dfp.delete(new Path("restore")));
		const head = (await git.getHeadCommit()).toString();

		await restorer.restore(deletion, [{ old: ARTICLE, new: ARTICLE }]);

		expect(await read(ARTICLE)).toBe(article("first version"));
		expect(Buffer.from(await readBuffer(IMAGE))).toEqual(IMAGE_BEFORE);
		expect(await read(COMMENTS)).toBe("comments: []\n");
		expect(await read(SECTION)).toBe("---\ntitle: Section to return\n---\n");
		expect((await git.getHeadCommit()).toString()).toBe(head);
		expect(await changed()).toEqual([SECTION, COMMENTS, ARTICLE, IMAGE].sort());
	});

	test("a deleted section comes back whole", async () => {
		const { dfp, commit, restorer, read, readBuffer } = await setup();
		await commit(() => dfp.write(new Path("restore/second.md"), "---\ntitle: Second\norder: 2\n---\n\nSecond\n"));
		const deletion = await commit(() => dfp.delete(new Path("restore")));

		await restorer.restore(deletion, [
			{ old: SECTION, new: SECTION },
			{ old: ARTICLE, new: ARTICLE },
			{ old: "restore/second.md", new: "restore/second.md" },
		]);

		expect(await read(SECTION)).toBe("---\ntitle: Section to return\n---\n");
		expect(await read(ARTICLE)).toBe(article("first version"));
		expect(await read("restore/second.md")).toContain("Second");
		expect(Buffer.from(await readBuffer(IMAGE))).toEqual(IMAGE_BEFORE);
	});

	test("a spoiled article goes back to the version before the change, with its own picture", async () => {
		const { dfp, commit, restorer, read, readBuffer } = await setup();
		const spoiling = await commit(async () => {
			await dfp.write(new Path(ARTICLE), article("spoiled"));
			await dfp.write(new Path(IMAGE), IMAGE_AFTER);
		});

		await restorer.restore(spoiling, [{ old: ARTICLE, new: ARTICLE }]);

		expect(await read(ARTICLE)).toBe(article("first version"));
		expect(Buffer.from(await readBuffer(IMAGE))).toEqual(IMAGE_BEFORE);
	});

	test("a picture another article shows stays as it is", async () => {
		const { dfp, commit, restorer, read, readBuffer } = await setup();
		await commit(() =>
			dfp.write(new Path("restore/neighbour.md"), "---\ntitle: Neighbour\n---\n\n![](./picture.png)\n"),
		);
		const spoiling = await commit(async () => {
			await dfp.write(new Path(ARTICLE), article("spoiled"));
			await dfp.write(new Path(IMAGE), IMAGE_AFTER);
		});

		await restorer.restore(spoiling, [{ old: ARTICLE, new: ARTICLE }]);

		expect(await read(ARTICLE)).toBe(article("first version"));
		expect(Buffer.from(await readBuffer(IMAGE))).toEqual(IMAGE_AFTER);
	});

	test("articles the returned one links to stay away", async () => {
		const { dfp, commit, restorer, exists } = await setup();
		await commit(async () => {
			await dfp.write(new Path("restore/linked.md"), "---\ntitle: Linked\n---\n\nLinked\n");
			await dfp.write(new Path(ARTICLE), `${article("first version")}\n[Linked](./linked.md)\n`);
		});
		const deletion = await commit(() => dfp.delete(new Path("restore")));

		await restorer.restore(deletion, [{ old: ARTICLE, new: ARTICLE }]);

		expect(await exists(ARTICLE)).toBe(true);
		expect(await exists("restore/linked.md")).toBe(false);
	});

	test("a renamed article does not go back over another article on its old place", async () => {
		const { dfp, commit, restorer, read } = await setup();
		const renaming = await commit(() => dfp.move(new Path(ARTICLE), new Path("restore/renamed.md")));
		await commit(() => dfp.write(new Path(ARTICLE), article("another article")));

		await expect(restorer.restore(renaming, [{ old: ARTICLE, new: "restore/renamed.md" }])).rejects.toThrow(
			t("git.restore.error.occupied"),
		);
		expect(await read(ARTICLE)).toBe(article("another article"));
	});

	test("a renamed article goes back to its old place and the new one goes away", async () => {
		const { dfp, commit, restorer, exists } = await setup();
		const renaming = await commit(() => dfp.move(new Path(ARTICLE), new Path("restore/renamed.md")));

		await restorer.restore(renaming, [{ old: ARTICLE, new: "restore/renamed.md" }]);

		expect(await exists(ARTICLE)).toBe(true);
		expect(await exists("restore/renamed.md")).toBe(false);
	});

	test("refuses to delete an article the commit did not rename", async () => {
		const { dfp, commit, restorer, exists } = await setup();
		await commit(() => dfp.write(new Path("restore/other.md"), "---\ntitle: Other\norder: 2\n---\n\nOther\n"));
		const deletion = await commit(() => dfp.delete(new Path(ARTICLE)));

		await expect(restorer.restore(deletion, [{ old: ARTICLE, new: "restore/other.md" }])).rejects.toThrow(
			"Not a rename of this commit",
		);
		expect(await exists("restore/other.md")).toBe(true);
		expect(await exists(ARTICLE)).toBe(false);
	});

	test("refuses a path outside the catalog", async () => {
		const { dfp, commit, restorer, exists } = await setup();
		const outside = join(TEST_GIT_CATALOG_PATH, "..", "restore-outside.md");
		writeFileSync(outside, "outside\n");
		const deletion = await commit(() => dfp.delete(new Path(ARTICLE)));

		try {
			await expect(restorer.restore(deletion, [{ old: ARTICLE, new: "../restore-outside.md" }])).rejects.toThrow(
				"Only articles of the catalog are returned",
			);
			expect(existsSync(outside)).toBe(true);
			expect(await exists(ARTICLE)).toBe(false);
		} finally {
			rmSync(outside, { force: true });
		}
	});

	test("refuses to write over another article that took the place", async () => {
		const { dfp, commit, restorer, read } = await setup();
		const deletion = await commit(() => dfp.delete(new Path(ARTICLE)));
		await commit(() => dfp.write(new Path(ARTICLE), article("another article")));

		await expect(restorer.restore(deletion, [{ old: ARTICLE, new: ARTICLE }])).rejects.toThrow(
			t("git.restore.error.occupied"),
		);
		expect(await read(ARTICLE)).toBe(article("another article"));
	});

	test("refuses to write over changes that are not published yet", async () => {
		const { dfp, commit, restorer, read } = await setup();
		const spoiling = await commit(() => dfp.write(new Path(ARTICLE), article("spoiled")));
		await dfp.write(new Path(ARTICLE), article("being edited"));

		await expect(restorer.restore(spoiling, [{ old: ARTICLE, new: ARTICLE }])).rejects.toThrow(
			t("git.restore.error.unpublished"),
		);
		expect(await read(ARTICLE)).toBe(article("being edited"));
	});

	test("a failed write leaves the work tree as it was", async () => {
		const { dfp, catalog, commit, restorer, exists, changed } = await setup();
		const deletion = await commit(() => dfp.delete(new Path("restore")));
		const plan = await restorer.plan(deletion, [{ old: ARTICLE, new: ARTICLE }]);
		const broken = new Map(plan.writes);
		broken.set("restore/\0broken.md", Buffer.from("x"));

		await expect(catalog.repo.gvc.restoreFiles(broken, plan.deletes)).rejects.toThrow();

		expect(await exists(ARTICLE)).toBe(false);
		expect(await changed()).toEqual([]);
	});
});
