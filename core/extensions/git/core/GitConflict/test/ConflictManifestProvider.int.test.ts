import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import type { ArticleConflictRecord } from "@ext/git/core/GitConflict/model/ArticleConflict";

const record: ArticleConflictRecord = {
	base: { oid: "base", path: "article.md" },
	incoming: { oid: "incoming", path: "article.md" },
	incomingCommit: { authorEmail: "test@test.com", authorName: "Test", oid: "commit", timestamp: 1 },
	mineFallback: null,
	operationId: "merge",
	path: "article.md",
	properties: [],
	unresolvedCount: 1,
};

let sandbox: string;

afterEach(() => rmSync(sandbox, { recursive: true, force: true }));

test.each(["relative", "absolute"])("stores conflicts through a %s gitdir outside the workspace", async (mode) => {
	sandbox = mkdtempSync(join(tmpdir(), "gx-conflict-gitdir-"));
	const workspace = join(sandbox, "workspace");
	const metadata = join(sandbox, "metadata");
	mkdirSync(join(workspace, "catalog"), { recursive: true });
	mkdirSync(join(metadata, "gramax/blobs"), { recursive: true });
	writeFileSync(join(workspace, "catalog/.git"), "invalid gitdir\n");
	writeFileSync(join(metadata, "gramax/blobs/base"), "base content");
	writeFileSync(join(metadata, "gramax/blobs/orphan"), "orphan content");
	const provider = new ConflictManifestProvider(new Path("catalog"), new DiskFileProvider(new Path(workspace)));

	await expect(provider.read()).rejects.toThrow("Invalid gitdir file");
	writeFileSync(join(workspace, "catalog/.git"), `gitdir: ${mode === "relative" ? "../../metadata" : metadata}\n`);
	await provider.saveConflict(record);

	expect(JSON.parse(readFileSync(join(metadata, "gramax/conflicts.json"), "utf8")).files["article.md"]).toEqual(
		record,
	);
	expect(await provider.readSnapshotAsBinary(record.base)).toEqual(Buffer.from("base content"));
	expect(await provider.readSnapshot(record.base)).toEqual({ content: "base content", kind: "available" });
	expect(await provider.sweepSnapshots()).toBe(1);
	await provider.discardAll();
	expect((await provider.read()).files).toEqual({});
});
