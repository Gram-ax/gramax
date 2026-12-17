import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ApplicationCache from "@app/cache/ApplicationCache";
import type { AppConfig } from "@app/config/AppConfig";
import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import FileStructureEventHandlers from "@core/FileStructue/events/FileStuctureEventHandlers";
import OperationRegistry from "@core/Operations/OperationRegistry";
import YamlFileConfig from "@core/utils/YamlFileConfig";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import NoActiveWorkspace from "@ext/workspace/error/NoActiveWorkspaceError";
import WorkspaceManager from "@ext/workspace/WorkspaceManager";

const makeWm = () =>
	new WorkspaceManager(
		(path) => MountFileProvider.fromDefault(new Path(path)),
		(fs) => new FileStructureEventHandlers(fs).mount(),
		() => [] as never,
		new RepositoryProvider(null, new OperationRegistry(), new ApplicationCache()),
		{ versioning: { enabled: false } } as AppConfig,
		YamlFileConfig.dummy(),
	);

let root: string;

const addWorkspace = (wm: WorkspaceManager, name: string) =>
	wm.addWorkspace(join(root, name), { name, icon: "layers" }, true);

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "gx-ws-remove-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

describe("WorkspaceManager.removeWorkspace", () => {
	test("keeps the open workspace when another one is removed", async () => {
		const wm = makeWm();
		const a = await addWorkspace(wm, "A");
		const b = await addWorkspace(wm, "B");
		const c = await addWorkspace(wm, "C");
		await wm.setWorkspace(c);
		const open = wm.current();

		await wm.removeWorkspace(b);

		// The same instance: not reopened, and not swapped for the first one in the list (A).
		expect(wm.current()).toBe(open);
		expect(wm.current().path()).toBe(c);
		expect(wm.workspaces().map((w) => w.path)).toEqual([a, c]);
	});

	test("opens the remaining workspace when the open one is removed", async () => {
		const wm = makeWm();
		const a = await addWorkspace(wm, "A");
		const b = await addWorkspace(wm, "B");
		await wm.setWorkspace(b);

		await wm.removeWorkspace(b);

		expect(wm.current().path()).toBe(a);
	});

	test("leaves no open workspace when the last one is removed", async () => {
		const wm = makeWm();
		const a = await addWorkspace(wm, "A");
		await wm.setWorkspace(a);

		await wm.removeWorkspace(a);

		expect(wm.hasWorkspace()).toBe(false);
		expect(() => wm.current()).toThrow(NoActiveWorkspace);
	});

	test("removes a workspace while none is open", async () => {
		const wm = makeWm();
		const a = await addWorkspace(wm, "A");
		const b = await addWorkspace(wm, "B");

		await wm.removeWorkspace(b);

		expect(wm.hasWorkspace()).toBe(false);
		expect(wm.workspaces().map((w) => w.path)).toEqual([a]);
	});
});
