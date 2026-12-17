/** @jest-environment node */

import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";

const mockRustCall = jest.fn();
jest.mock("@app/resolveModule/rustcall", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (...args: unknown[]) => mockRustCall(...args),
}));

beforeEach(() => mockRustCall.mockReset());

test("an optional mounted file reaches the backend in one read with its absence expectation", async () => {
	const fp: FileProvider = MountFileProvider.fromDefault(new Path("/workspace"));
	mockRustCall.mockResolvedValue(Buffer.from("manifest"));

	await expect(fp.read(new Path("docs/.git/gramax/conflicts.json"), { expectedNotFound: true })).resolves.toBe(
		"manifest",
	);

	expect(mockRustCall.mock.calls).toEqual([
		[
			"fs.read_file",
			{ scope: { kind: "disk", root: "/workspace" }, path: "docs/.git/gramax/conflicts.json" },
			{ expectedNotFound: true },
		],
	]);
});

test("ordinary reads preserve their default transport", async () => {
	const fp = MountFileProvider.fromDefault(new Path("/workspace"));
	mockRustCall.mockResolvedValue(Buffer.from("article"));

	await expect(fp.read(new Path("docs/article.md"))).resolves.toBe("article");
	expect(mockRustCall.mock.calls).toEqual([
		["fs.read_file", { scope: { kind: "disk", root: "/workspace" }, path: "docs/article.md" }, undefined],
	]);
});
