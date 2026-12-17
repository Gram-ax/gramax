import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ApplicationCache from "@app/cache/ApplicationCache";
import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import type GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";

describe("WorkdirRepository.subscribeFpEvents", () => {
	let root: string;
	let fp: MountFileProvider;
	let add: jest.Mock;
	let repo: WorkdirRepository;

	beforeEach(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-workdir-fp-"));
		fp = MountFileProvider.fromDefault(new Path(root));
		await fp.mkdir(new Path("docs"));
		add = jest.fn().mockResolvedValue(undefined);
		const gvc = { add } as unknown as GitVersionControl;
		repo = new WorkdirRepository(new Path("docs"), fp, gvc, null, new ApplicationCache(), true);
	});

	afterEach(() => {
		repo.unsubscribeEvents();
		rmSync(root, { recursive: true, force: true });
	});

	test("calling subscribeFpEvents multiple times does not double-subscribe", async () => {
		repo.subscribeFpEvents();
		repo.subscribeFpEvents();

		await fp.write(new Path("docs/a.md"), "# A\n");
		await repo.flushGitStaging();

		expect(add).toHaveBeenCalledTimes(1);
		expect(add).toHaveBeenCalledWith([new Path("a.md")]);
	});

	test("unsubscribeEvents detaches listeners and allows re-subscribing cleanly", async () => {
		repo.subscribeFpEvents();
		repo.unsubscribeEvents();

		await fp.write(new Path("docs/ignored.md"), "# Ignored\n");
		await repo.flushGitStaging();
		expect(add).not.toHaveBeenCalled();

		repo.subscribeFpEvents();
		await fp.write(new Path("docs/restored.md"), "# Restored\n");
		await repo.flushGitStaging();

		expect(add).toHaveBeenCalledTimes(1);
		expect(add).toHaveBeenCalledWith([new Path("restored.md")]);
	});

	test("flushGitStaging with resume false awaits active staging without unpausing paused staging", async () => {
		repo.subscribeFpEvents();
		repo.pauseGitStaging();

		await fp.write(new Path("docs/paused.md"), "# Paused\n");
		await repo.flushGitStaging({ resume: false });
		expect(add).not.toHaveBeenCalled();

		await repo.flushGitStaging();
		expect(add).toHaveBeenCalledTimes(1);
		expect(add).toHaveBeenCalledWith([new Path("paused.md")]);
	});
});
