/** @jest-environment node */
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type Context from "@core/Context/Context";
import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import { branchInfo, lfsPointer } from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";
import findVideoResource from "@ext/media/logic/findVideoResource";
import getFile from "./getFile";

// biome-ignore lint/style/useNamingConvention: the marker jest needs to hand back an ES-module mock
jest.mock("@ext/media/logic/findVideoResource", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("@ext/git/core/GitCommands/LibGit2IntermediateCommands", () => ({
	...jest.requireActual("@ext/git/core/GitCommands/LibGit2IntermediateCommands"),
	lfsPointer: jest.fn(),
	branchInfo: jest.fn(),
}));

type GetFileArgs = Parameters<typeof getFile.do>[0];

const OID = "6e35e4c2e7ab5b2b1a6f3ef4b8c7d6a5e4f3c2b1a0918273645546372819a0b1";
const POINTER = `version https://git-lfs.github.com/spec/v1\noid sha256:${OID}\nsize 5000\n`;

let root: string;

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "video-get-file-"));
	await mkdir(join(root, "docs"));
	Reflect.set(getFile, "_app", {
		wm: { current: () => ({ getFileProvider: () => MountFileProvider.fromDefault(new Path(root)) }) },
	});
});

afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});

const ask = (src: string, download = false) => {
	jest.mocked(findVideoResource).mockResolvedValue({
		owner: {} as never,
		absolutePath: new Path(`docs/${src}`),
	});
	return getFile.do({
		ctx: {} as Context,
		src: new Path(`./${src}`),
		articlePath: new Path("docs/video.md"),
		catalogName: "docs",
		download,
		signal: new AbortController().signal,
		providerType: undefined as GetFileArgs["providerType"],
	});
};

describe("article/video/getFile", () => {
	it("names a download by its file, a literal percent sign too", async () => {
		await writeFile(join(root, "docs/50%.mp4"), "video");
		expect(await ask("50%.mp4", true)).toMatchObject({ attachment: "50%.mp4" });
	});

	it("serves nothing for an LFS pointer whose object is not on disk", async () => {
		await writeFile(join(root, "docs/clip.mp4"), POINTER);
		expect(await ask("clip.mp4")).toBeUndefined();
	});

	describe("for a file of a git tree", () => {
		const VIDEO = Buffer.alloc(5000, 7);
		const readAsBinary = jest.fn(async () => VIDEO);

		const headAt = (commit: string) =>
			jest
				.mocked(branchInfo)
				.mockResolvedValue({ lastCommitOid: commit } as Awaited<ReturnType<typeof branchInfo>>);

		beforeEach(() => {
			readAsBinary.mockClear();
			headAt("c1");
			const tree = {
				exists: async () => true,
				getStat: async () => ({ size: VIDEO.length }),
				readAsBinary,
				getNativeScope: () => ({ scope: { kind: "git", repo: root, scope: "HEAD" }, scopedPath: "clip.mp4" }),
			};
			Reflect.set(getFile, "_app", { wm: { current: () => ({ getFileProvider: () => tree }) } });
		});

		it("serves a video outside LFS from memory, read once", async () => {
			jest.mocked(lfsPointer).mockResolvedValue(null);

			expect(await ask("clip.mp4")).toEqual({ mime: "video/mp4", content: VIDEO });
			expect(readAsBinary).toHaveBeenCalledTimes(1);
		});

		it("reads a video outside LFS from git once for all the ranges a player asks, at once or one after another", async () => {
			jest.mocked(lfsPointer).mockResolvedValue(null);

			const answers = await Promise.all([ask("once.mp4"), ask("once.mp4")]);
			answers.push(await ask("once.mp4"));

			for (const answer of answers) expect(answer).toEqual({ mime: "video/mp4", content: VIDEO });
			expect(readAsBinary).toHaveBeenCalledTimes(1);
		});

		it("reads the video again once the branch moves on, though its size has not changed", async () => {
			jest.mocked(lfsPointer).mockResolvedValue(null);

			const now = Date.now();
			await ask("moved.mp4");
			headAt("c2");
			await ask("moved.mp4");
			// The branch is looked at again past a few seconds: a player's ranges do not each take the repository's lock.
			const later = jest.spyOn(Date, "now").mockReturnValue(now + 60_000);
			await ask("moved.mp4");
			await ask("moved.mp4");

			expect(readAsBinary).toHaveBeenCalledTimes(2);
			later.mockRestore();
		});

		it("serves nothing for an LFS pointer, and reads neither it nor its object", async () => {
			jest.mocked(lfsPointer).mockResolvedValue({ oid: OID, size: 5000 });

			expect(await ask("clip.mp4")).toBeUndefined();
			expect(readAsBinary).not.toHaveBeenCalled();
		});
	});
});
