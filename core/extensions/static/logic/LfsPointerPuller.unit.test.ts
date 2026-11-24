import Path from "@core/FileProvider/Path/Path";
import { pullLfsResourceIfPointer } from "@core/GitLfs/logic/pullLfsResourceIfPointer";
import { WorkspaceLfsPointerPuller } from "./LfsPointerPuller";

jest.mock("@core/GitLfs/logic/pullLfsResourceIfPointer", () => ({ pullLfsResourceIfPointer: jest.fn() }));

const POINTER = Buffer.from(
	"version https://git-lfs.github.com/spec/v1\noid sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef\nsize 12345\n",
);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(300, 1)]);

const ctx = {} as never;
const rp = {} as never;
const catalog = { repo: {} } as never;
const path = new Path("docs/img.png");

/** The workspace file provider of a catalog whose file reads `content` once the pull is over. */
const makeFp = (content: Buffer) => ({ readAsBinary: jest.fn(async () => content) });

beforeEach(() => jest.clearAllMocks());

describe("WorkspaceLfsPointerPuller (cloud upload)", () => {
	it("pulls through the editor's path with the workspace credentials and returns the file", async () => {
		const fp = makeFp(PNG);
		const puller = new WorkspaceLfsPointerPuller(fp as never, catalog, ctx, rp);

		expect(await puller.pull(path)).toBe(PNG);
		expect(pullLfsResourceIfPointer).toHaveBeenCalledWith({ fp, catalog, absolutePath: path, ctx, rp });
	});

	it("still a pointer after the pull (no credentials for the storage): fails naming the file", async () => {
		const puller = new WorkspaceLfsPointerPuller(makeFp(POINTER) as never, catalog, ctx, rp);

		await expect(puller.pull(path)).rejects.toThrow("docs/img.png");
	});

	it("a failed pull fails the upload with the git error", async () => {
		(pullLfsResourceIfPointer as jest.Mock).mockRejectedValueOnce(new Error("remote: access denied"));
		const puller = new WorkspaceLfsPointerPuller(makeFp(POINTER) as never, catalog, ctx, rp);

		await expect(puller.pull(path)).rejects.toThrow("remote: access denied");
	});
});
