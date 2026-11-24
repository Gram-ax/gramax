import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { lfsPointer } from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";
import readVideoFileState from "@ext/media/logic/readVideoFileState";

jest.mock("@ext/git/core/GitCommands/LibGit2IntermediateCommands", () => ({ lfsPointer: jest.fn() }));

const OID = "6e35e4c2e7ab5b2b1a6f3ef4b8c7d6a5e4f3c2b1a0918273645546372819a0b1";
const POINTER = `version https://git-lfs.github.com/spec/v1\noid sha256:${OID}\nsize 230210686\n`;
const PATH = new Path("docs/article/clip.mp4");

const lfsPointerMock = jest.mocked(lfsPointer);

const diskFp = (content: string | null, size = content?.length ?? 0) => {
	const readAsBinary = jest.fn(async () => Buffer.from(content));
	const fp = {
		exists: async () => content !== null,
		getStat: async () => ({ size }),
		readAsBinary,
	} as unknown as FileProvider;
	return { fp, readAsBinary };
};

const treeFp = (scope: unknown = "HEAD", exists = true, size = 230210686) => {
	const getStat = jest.fn(async () => ({ size }));
	const readAsBinary = jest.fn();
	const fp = {
		exists: async () => exists,
		getStat,
		readAsBinary,
		getNativeScope: () => ({
			scope: { kind: "git", repo: "/data/docs.git", scope },
			scopedPath: "article/clip.mp4",
		}),
	} as unknown as FileProvider;
	return { fp, getStat, readAsBinary };
};

afterEach(() => lfsPointerMock.mockReset());

describe("readVideoFileState on disk", () => {
	it("reads an unfetched pointer", async () => {
		expect(await readVideoFileState(diskFp(POINTER).fp, PATH)).toEqual({
			kind: "pointer",
			oid: OID,
			size: 230210686,
		});
	});

	it("does not read a file larger than a pointer", async () => {
		const { fp, readAsBinary } = diskFp("x", 5_000_000);
		expect(await readVideoFileState(fp, PATH)).toEqual({ kind: "content" });
		expect(readAsBinary).not.toHaveBeenCalled();
	});

	it("reports a missing file", async () => {
		expect(await readVideoFileState(diskFp(null).fp, PATH)).toEqual({ kind: "missing" });
	});
});

describe("readVideoFileState in a git tree", () => {
	it("asks git for the pointer and reads neither the blob nor the object behind it", async () => {
		lfsPointerMock.mockResolvedValue({ oid: OID, size: 230210686 });
		const { fp, getStat, readAsBinary } = treeFp();

		expect(await readVideoFileState(fp, PATH)).toEqual({ kind: "pointer", oid: OID, size: 230210686 });
		expect(lfsPointerMock).toHaveBeenCalledWith({
			repoPath: "/data/docs.git",
			scope: "HEAD",
			path: "article/clip.mp4",
		});
		expect(getStat).not.toHaveBeenCalled();
		expect(readAsBinary).not.toHaveBeenCalled();
	});

	it.each([
		["a commit", { commit: "abc" }],
		["a branch or a tag", { reference: "v1" }],
	])("reads the pointer of a version at %s", async (_, scope) => {
		lfsPointerMock.mockResolvedValue({ oid: OID, size: 230210686 });
		expect((await readVideoFileState(treeFp(scope).fp, PATH)).kind).toBe("pointer");
		expect(lfsPointerMock).toHaveBeenCalledWith(expect.objectContaining({ scope }));
	});

	it("takes a blob that is not a pointer for content", async () => {
		lfsPointerMock.mockResolvedValue(null);
		expect(await readVideoFileState(treeFp().fp, PATH)).toEqual({ kind: "content" });
	});

	it("reports a file the tree does not have without asking git for its pointer", async () => {
		expect(await readVideoFileState(treeFp("HEAD", false).fp, PATH)).toEqual({ kind: "missing" });
		expect(lfsPointerMock).not.toHaveBeenCalled();
	});
});
