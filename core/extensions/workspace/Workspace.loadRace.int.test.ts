import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";

const NAME = "docs";
const userData: SourceData = { sourceType: SourceType.gitHub, userEmail: "test@test.test", userName: "test" };

let root: string;
let app: Application;

const write = (path: string, content: string) => {
	mkdirSync(dirname(join(root, path)), { recursive: true });
	writeFileSync(join(root, path), content);
};

/** Holds every repository lookup until `open()`, the way a wasm git call queued behind others does. */
const holdRepositoryLookups = () => {
	let open: () => void;
	const gate = new Promise<void>((resolve) => {
		open = resolve;
	});
	let reachedLookup: () => void;
	const reached = new Promise<void>((resolve) => {
		reachedLookup = resolve;
	});
	let calls = 0;
	const original = RepositoryProvider.prototype.getRepositoryByPath;
	const spy = jest.spyOn(RepositoryProvider.prototype, "getRepositoryByPath").mockImplementation(async function (
		this: RepositoryProvider,
		...args
	) {
		calls++;
		reachedLookup();
		await gate;
		return original.apply(this, args);
	});
	return { reached, open: () => open(), calls: () => calls, restore: () => spy.mockRestore() };
};

describe("A catalog asked for while it loads", () => {
	beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-load-race-"));
		process.env.ROOT_PATH = root;
		write(`${NAME}/.doc-root.yaml`, "title: Docs\n");
		write(`${NAME}/a.md`, "# A\n");
		await GitVersionControl.init(MountFileProvider.fromDefault(new Path(root)).default(), new Path(NAME), userData);
		app = await getApp();
	});

	beforeEach(async () => {
		await app.wm.setWorkspace(app.wm.current().path());
	});

	afterAll(async () => {
		await RepositoryProvider.resetRepo();
		rmSync(root, { recursive: true, force: true });
		delete global.app;
	});

	test("comes with its repository to every caller, and is loaded once", async () => {
		const workspace = app.wm.current();
		const lookups = holdRepositoryLookups();
		try {
			const first = workspace.getContextlessCatalog(NAME);
			await lookups.reached;

			// The repository as the second caller receives it, before anything else can attach it. A bare
			// `NullRepository` has no version control, and a sync on it answers without fetching.
			const second = workspace.getContextlessCatalog(NAME).then((catalog) => ({
				catalog,
				versionControl: catalog.repo.gvc,
			}));
			lookups.open();

			const [loaded, asked] = await Promise.all([first, second]);
			expect(asked.versionControl).toBeTruthy();
			expect(asked.catalog).toBe(loaded);
			expect(lookups.calls()).toBe(1);
		} finally {
			lookups.open();
			lookups.restore();
		}
	});

	test("stays removed when it is removed before its repository is open", async () => {
		const workspace = app.wm.current();
		const lookups = holdRepositoryLookups();
		try {
			const loading = workspace.getContextlessCatalog(NAME);
			await lookups.reached;

			await workspace.removeCatalog(NAME, false);
			lookups.open();
			await loading;

			expect(workspace.getAllCatalogs().has(NAME)).toBe(false);
		} finally {
			lookups.open();
			lookups.restore();
		}
	});

	test("does not overwrite the entry that replaced it before its repository was open", async () => {
		const workspace = app.wm.current();
		const replacement = await Reflect.get(workspace, "_fs").getCatalogEntryByPath(new Path(NAME));
		const lookups = holdRepositoryLookups();
		try {
			const loading = workspace.getContextlessCatalog(NAME);
			await lookups.reached;

			await workspace.removeCatalog(NAME, false);
			workspace.addCatalogEntry(replacement);
			lookups.open();
			await loading;

			expect(workspace.getAllCatalogs().get(NAME)).toBe(replacement);
		} finally {
			lookups.open();
			lookups.restore();
		}
	});
});
