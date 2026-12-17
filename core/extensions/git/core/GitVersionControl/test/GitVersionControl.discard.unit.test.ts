import Path from "@core/FileProvider/Path/Path";
import GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

const makeGvc = (changes: Array<{ path: Path; status: FileStatus }>, filePaths: Path[]) => {
	const calls: string[] = [];
	const gitRepository = {
		add: jest.fn(async (paths?: Path[], force?: boolean) => {
			calls.push(`add:${paths?.map((p) => p.value).join(",")}:force=${Boolean(force)}`);
		}),
		restore: jest.fn(async (staged: boolean, paths: Path[]) => {
			calls.push(`restore:staged=${staged}:${paths.map((p) => p.value).join(",")}`);
		}),
		resetCachedStatus: jest.fn(),
		getCurrentBranch: jest.fn(),
		getCurrentBranchName: jest.fn(),
		getHeadCommit: jest.fn(),
		getAllBranches: jest.fn(),
	};

	const emit = jest.fn(async (name: string) => {
		calls.push(`emit:${name}`);
	});

	const gvc = Object.create(GitVersionControl.prototype) as GitVersionControl;
	Reflect.set(gvc, "_gitRepository", gitRepository);
	Reflect.set(gvc, "_events", { emit });
	Reflect.set(
		gvc,
		"getChanges",
		jest.fn(async () => changes),
	);
	Reflect.set(
		gvc,
		"resetCachedStatus",
		jest.fn(() => {
			calls.push("resetCachedStatus");
		}),
	);
	Reflect.set(
		gvc,
		"_getVersionControlsAndItsFiles",
		jest.fn(async () => new Map([[gvc, filePaths]])),
	);

	return { calls, emit, gvc };
};

describe("GitVersionControl.discard", () => {
	test("clears conflict stages via forced add and restores index only for conflicted paths", async () => {
		const filePaths = [new Path("policy.md"), new Path("notes.md"), new Path("logo.png")];
		const { calls, emit, gvc } = makeGvc(
			[
				{ path: new Path("policy.md"), status: FileStatus.conflict },
				{ path: new Path("notes.md"), status: FileStatus.modified },
				{ path: new Path("logo.png"), status: FileStatus.conflict },
			],
			filePaths,
		);

		await gvc.discard(filePaths);

		expect(calls).toEqual([
			"restore:staged=true:policy.md,notes.md,logo.png",
			"restore:staged=false:policy.md,notes.md,logo.png",
			"add:policy.md,logo.png:force=true",
			"restore:staged=true:policy.md,logo.png",
			"resetCachedStatus",
			"emit:files-changed",
			"emit:reset",
		]);
		expect(emit).toHaveBeenCalledWith("reset", { paths: filePaths, reason: "discard" });
	});

	test("skips forced add when discarding non-conflicted paths", async () => {
		const filePaths = [new Path("notes.md"), new Path("broken\0.md")];
		const { calls, gvc } = makeGvc([{ path: new Path("notes.md"), status: FileStatus.modified }], filePaths);

		await gvc.discard(filePaths);

		expect(calls).toEqual([
			"restore:staged=true:notes.md,broken\0.md",
			"restore:staged=false:notes.md,broken\0.md",
			"resetCachedStatus",
			"emit:files-changed",
			"emit:reset",
		]);
	});
});
