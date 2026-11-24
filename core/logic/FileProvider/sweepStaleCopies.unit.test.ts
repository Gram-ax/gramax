import { mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import { sweepStaleCopies } from "./sweepStaleCopies";

const HOUR = 60 * 60 * 1000;

let root: string;
const at = (path: string) => join(root, path);
const write = (path: string, ageMs: number) => {
	writeFileSync(at(path), "copy");
	const time = new Date(Date.now() - ageMs);
	utimesSync(at(path), time, time);
};

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "gx-stale-copies-"));
	mkdirSync(at("docs/.git/gramax-copying"), { recursive: true });
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

test("the copies a crashed move left are removed, the ones still being made stay", async () => {
	write("docs/.git/gramax-copying/clip.mp4.10.0.copying", 2 * HOUR);
	write("docs/.git/gramax-copying/clip.mp4.10.1.copying", 60_000);
	write(".docs.10.2.copying", 2 * HOUR);
	write(".docs.10.3.copying", 60_000);
	write("docs/.workspace-note", 2 * HOUR);

	await sweepStaleCopies(new DiskFileProvider(root));

	expect(readdirSync(at("docs/.git/gramax-copying"))).toEqual(["clip.mp4.10.1.copying"]);
	expect(readdirSync(root).sort()).toEqual([".docs.10.3.copying", "docs"]);
	expect(readdirSync(at("docs")).sort()).toEqual([".git", ".workspace-note"]);
});
