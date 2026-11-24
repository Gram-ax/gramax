/**
 * @jest-environment node
 */

import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import FileStructure from "@core/FileStructue/FileStructure";
import { XxHash } from "@core/Hash/Hasher";
import OperationRegistry from "@core/Operations/OperationRegistry";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import cloneSubject from "@ext/storage/logic/cloneSubject";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import StorageProvider from "@ext/storage/logic/StorageProvider";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

// Refuses the connection at once, so a clone that starts fails on the network rather than on its target.
const data = {
	source: {
		sourceType: SourceType.gitHub,
		domain: "127.0.0.1:1",
		protocol: "http",
		token: "",
		userEmail: "test@test.test",
		userName: "test",
	},
	group: "group",
	name: "repo",
	url: "http://127.0.0.1:1/group/repo.git",
} as never as GitStorageData;

describe("StorageProvider.clone target", () => {
	let root: string;
	let fs: FileStructure;
	const sp = new StorageProvider(new OperationRegistry(), null);

	// `clone` throws at the call when the target is refused; the test asks for a promise either way.
	const clone = async (out: string) =>
		sp.clone(fs, {
			out: new Path(out),
			subject: cloneSubject("/ws", out),
			branch: "master",
			data,
			onFinish: () => false,
		});

	beforeAll(async () => {
		await XxHash.init();
		root = mkdtempSync(join(tmpdir(), "gx-clone-target-"));
		const fp = MountFileProvider.fromDefault(new Path(root));
		await fp.createRootPathIfNeed();
		fs = new FileStructure(fp, false, []);
	});

	afterAll(() => rmSync(root, { recursive: true, force: true }));

	test.each(["catalog", "group/plain", ".workspace/tools"])("starts a clone into %s", async (out) => {
		const outcome = await clone(out);

		expect(outcome.status).toBe("error");
	});

	test.each([
		"",
		".",
		"..",
		"../outside",
		"group/../../outside",
		"group/./plain",
		"group//plain",
		"/tmp/outside",
		"group\\..\\..\\outside",
		"..\\outside",
		"\\\\host\\share",
		"//host/share",
		"C:\\outside",
		"C:/outside",
	])("refuses to clone into %j", async (out) => {
		await expect(clone(out)).rejects.toThrow(/clone target/);
	});
});
