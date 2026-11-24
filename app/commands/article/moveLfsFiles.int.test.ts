import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import moveArticle from "@app/commands/article/move";
import { getConfig } from "@app/config/AppConfig";
import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import * as lfsSource from "@core/GitLfs/logic/pullGitLfsObjects";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import User from "@ext/security/logic/User/User";

const CONTENT = Buffer.from("the actual attachment, not its LFS pointer");
const OID = createHash("sha256").update(CONTENT).digest("hex");
const POINTER = `version https://git-lfs.github.com/spec/v1\noid sha256:${OID}\nsize ${CONTENT.length}\n`;
const OBJECT = `.git/lfs/objects/${OID.slice(0, 2)}/${OID.slice(2, 4)}/${OID}`;

let root: string;
let app: Application;
let ctx: Context;

const write = (path: string, content: string | Buffer) => {
	mkdirSync(dirname(join(root, path)), { recursive: true });
	writeFileSync(join(root, path), content);
};
const read = (path: string) => readFileSync(join(root, path));

const move = (path = "src/section/_index.md", resolution: "replace" | null = null) =>
	moveArticle.do({
		ctx,
		setName: "section",
		setTitle: "Section",
		articlePath: new Path(path),
		sourceCatalogName: "src",
		targetWorkspacePath: app.wm.current().path(),
		targetCatalogName: "dst",
		resolution,
	});

beforeEach(async () => {
	delete global.app;
	delete global.commands;
	delete global.config;
	root = mkdtempSync(join(tmpdir(), "gx-move-lfs-"));
	process.env.ROOT_PATH = root;
	for (const name of ["src", "dst"]) {
		write(`${name}/.doc-root.yaml`, `title: ${name}\n`);
		execFileSync("git", ["init", "-q", join(root, name)]);
	}
	write("src/section/_index.md", "---\ntitle: Section\n---\n\nUnpublished article edits.\n");
	write("src/section/nested/renamed.bin", POINTER);
	write("src/unrelated.bin", POINTER);
	write("dst/keep.md", "An unrelated article.\n");
	app = await getApp({ ...getConfig(), isReadOnly: false });
	ctx = { ...(await app.contextFactory.fromWeb({ language: "en" })), user: new User() };
	Reflect.set(moveArticle, "_app", app);
	jest.spyOn(lfsSource, "resolveGitLfsSourceData").mockResolvedValue({} as GitSourceData);
});

afterEach(async () => {
	const parts = join(root, ".workspace/parts");
	if (existsSync(parts)) expect(readdirSync(parts)).toEqual([]);
	jest.restoreAllMocks();
	await RepositoryProvider.resetRepo();
	rmSync(root, { recursive: true, force: true });
	delete global.app;
});

test("moves an unfetched nested attachment as real content, including a path absent from HEAD", async () => {
	jest.spyOn(GitVersionControl.prototype, "pullLfsObjects").mockImplementation(async (_data, paths, checkout) => {
		expect(paths.map((path) => path.value)).toEqual(["section/nested/renamed.bin"]);
		expect(checkout).toBe(false);
		write(`src/${OBJECT}`, CONTENT);
	});

	await move();

	expect(read("dst/section/nested/renamed.bin")).toEqual(CONTENT);
	expect(read("dst/section/_index.md").toString()).toContain("Unpublished article edits.");
	expect(read("src/unrelated.bin").toString()).toBe(POINTER);
});

test("uses a cached object while offline", async () => {
	write(`src/${OBJECT}`, CONTENT);
	jest.spyOn(lfsSource, "resolveGitLfsSourceData").mockResolvedValue(null);
	jest.spyOn(GitVersionControl.prototype, "pullLfsObjects").mockRejectedValue(new Error("offline"));

	await move();

	expect(read("dst/section/nested/renamed.bin")).toEqual(CONTENT);
});

test("preserves the source and replacement target when downloading an attachment fails", async () => {
	write("dst/section/_index.md", "---\ntitle: Section\n---\n\nKeep this target.\n");
	await app.wm.setWorkspace(app.wm.current().path());
	jest.spyOn(GitVersionControl.prototype, "pullLfsObjects").mockRejectedValue(
		new GitError(GitErrorCode.NetworkConntectionError, null, {}),
	);

	await expect(move(undefined, "replace")).rejects.toThrow(/renamed\.bin/);

	expect(read("src/section/nested/renamed.bin").toString()).toBe(POINTER);
	expect(read("src/section/_index.md").toString()).toContain("Unpublished article edits.");
	expect(read("dst/section/_index.md").toString()).toContain("Keep this target.");
});

test("refuses a pull that returns without the object, before converting a standalone article", async () => {
	write("src/page.md", "---\ntitle: Page\n---\n\n[Attachment](./file.bin)\n");
	write("src/file.bin", POINTER);
	await app.wm.setWorkspace(app.wm.current().path());
	jest.spyOn(GitVersionControl.prototype, "pullLfsObjects").mockResolvedValue(undefined);

	await expect(move("src/page.md")).rejects.toThrow(/file\.bin/);

	expect(read("src/page.md").toString()).toContain("./file.bin");
	expect(read("src/file.bin").toString()).toBe(POINTER);
	expect(existsSync(join(root, "dst/section"))).toBe(false);
});

test("prepares every object before changing any source pointer", async () => {
	const other = POINTER.replace(OID, "b".repeat(64));
	write("src/section/missing.bin", other);
	jest.spyOn(GitVersionControl.prototype, "pullLfsObjects").mockImplementation(async () => {
		write(`src/${OBJECT}`, CONTENT);
	});

	await expect(move()).rejects.toThrow(/missing\.bin/);

	expect(read("src/section/nested/renamed.bin").toString()).toBe(POINTER);
	expect(read("src/section/missing.bin").toString()).toBe(other);
});

test("does not overwrite an attachment edited while its object is downloading", async () => {
	jest.spyOn(GitVersionControl.prototype, "pullLfsObjects").mockImplementation(async () => {
		write(`src/${OBJECT}`, CONTENT);
		write("src/section/nested/renamed.bin", "New unpublished bytes.");
	});

	await expect(move()).rejects.toThrow(/renamed\.bin/);

	expect(read("src/section/nested/renamed.bin").toString()).toBe("New unpublished bytes.");
	expect(existsSync(join(root, "dst/section"))).toBe(false);
});

test("makes a transferred attachment publishable under the target's LFS masks", async () => {
	write(`src/${OBJECT}`, CONTENT);
	write("dst/.gitattributes", "*.bin filter=lfs diff=lfs merge=lfs -text\n");

	await move();
	const target = await app.wm.current().getContextlessCatalog("dst");
	await target.repo.gvc.add([new Path("section/nested/renamed.bin")]);

	expect(read(`dst/${OBJECT}`)).toEqual(CONTENT);
});

test("materializes a standalone article's attachment before its paths change", async () => {
	write("src/page.md", "---\ntitle: Page\n---\n\n[Attachment](./file.bin)\n");
	write("src/file.bin", POINTER);
	await app.wm.setWorkspace(app.wm.current().path());
	jest.spyOn(GitVersionControl.prototype, "pullLfsObjects").mockImplementation(async () => {
		write(`src/${OBJECT}`, CONTENT);
	});

	await move("src/page.md");

	expect(read("dst/section/file.bin")).toEqual(CONTENT);
	expect(read("dst/section/_index.md").toString()).toContain("file.bin");
});

test("refuses an incomplete cached object that a pull does not repair", async () => {
	write(`src/${OBJECT}`, CONTENT.subarray(0, 4));
	jest.spyOn(GitVersionControl.prototype, "pullLfsObjects").mockResolvedValue(undefined);

	await expect(move()).rejects.toThrow(/renamed\.bin/);

	expect(read("src/section/nested/renamed.bin").toString()).toBe(POINTER);
});

test("reads the LFS cache through a gitdir file", async () => {
	renameSync(join(root, "src/.git"), join(root, "metadata"));
	write("src/.git", "gitdir: ../metadata\n");
	write(`metadata/${OBJECT.slice(".git/".length)}`, CONTENT);
	await RepositoryProvider.resetRepo();
	await app.wm.setWorkspace(app.wm.current().path());

	await move();

	expect(read("dst/section/nested/renamed.bin")).toEqual(CONTENT);
});

test("leaves unexpected programming failures to the generic error handler", async () => {
	const failure = new TypeError("unexpected invariant failure");
	jest.spyOn(GitVersionControl.prototype, "pullLfsObjects").mockRejectedValue(failure);

	await expect(move()).rejects.toBe(failure);

	expect(read("src/section/nested/renamed.bin").toString()).toBe(POINTER);
});

test("names the attachment when it is deleted during its download", async () => {
	jest.spyOn(GitVersionControl.prototype, "pullLfsObjects").mockImplementation(async () => {
		write(`src/${OBJECT}`, CONTENT);
		unlinkSync(join(root, "src/section/nested/renamed.bin"));
	});

	await expect(move()).rejects.toBeInstanceOf(DefaultError);

	expect(read("src/section/_index.md").toString()).toContain("Unpublished article edits.");
	expect(existsSync(join(root, "dst/section"))).toBe(false);
});

test("preserves an edit to a later attachment while prepared files are being materialized", async () => {
	write("src/section/second.bin", POINTER);
	write(`src/${OBJECT}`, CONTENT);
	const original = DiskFileProvider.prototype.move;
	let edited: string;
	jest.spyOn(DiskFileProvider.prototype, "move").mockImplementation(async function (
		this: DiskFileProvider,
		from,
		to,
		outside,
	) {
		await original.call(this, from, to, outside);
		if (!edited && from.value.startsWith(".workspace/parts/") && to.value.startsWith("src/section/")) {
			edited = to.value.endsWith("second.bin") ? "src/section/nested/renamed.bin" : "src/section/second.bin";
			write(edited, "New bytes written during materialization.");
		}
	});

	await expect(move()).rejects.toBeInstanceOf(DefaultError);

	expect(read(edited).toString()).toBe("New bytes written during materialization.");
	expect(existsSync(join(root, "dst/section"))).toBe(false);
});
