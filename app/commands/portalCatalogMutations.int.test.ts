/**
 * @jest-environment node
 */

import { type CommandTree, findCommand } from "@app/commands";
import {
	addGitRemote,
	articleMd,
	callAsPortal,
	collectCommands,
	createSandbox,
	docRoot,
	PortalUser,
	resetServerApp,
	startServerApp,
} from "@app/test/serverAccess";
import type Application from "@app/types/Application";
import type Query from "@core/Api/Query";
import { isPortalCommandAllowed } from "@ext/agent/core/portalAccess";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import AllPermission from "@ext/security/logic/Permission/AllPermission";
import AllPermissionMap from "@ext/security/logic/PermissionMap/AllPermissionMap";
import User from "@ext/security/logic/User/User";
import cloneSubject from "@ext/storage/logic/cloneSubject";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { existsSync } from "fs";
import { join } from "path";

// What GES grants the catalogOwner role on one catalog.
const CATALOG_OWNER = ["ConfigureCatalog", "EditCatalog", "EditCatalogContent", "ReadCatalogContent"];

const REMOTE = "https://127.0.0.1:1";

const storageData = (name: string) => ({
	source: {
		sourceType: SourceType.gitHub,
		domain: "127.0.0.1:1",
		protocol: "https",
		token: "",
		userName: "reader",
		userEmail: "reader@test.com",
	},
	group: "group",
	name,
	url: `${REMOTE}/group/${name}.git`,
});

describe("catalog mutations on DocPortal", () => {
	let sandbox: ReturnType<typeof createSandbox>;
	let app: Application;
	let commands: CommandTree;
	let reader: PortalUser;
	let admin: PortalUser;
	let cloneTransport: jest.SpyInstance;

	const inWorkspace = (path: string) => existsSync(join(sandbox.root, path));

	const waitForClone = async (name: string) => {
		const subject = cloneSubject(app.wm.current().path(), name);
		const operation = app.rp.findGoingClone(subject);
		if (!operation) return;
		await new Promise<void>((resolve) => app.rp.onCloneSettled(operation, () => resolve()));
	};

	/** A clone of the catalog that is going and can be cancelled; `release` ends it. */
	const goingClone = (name: string) => {
		let release: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		let signal: AbortSignal;
		const state = app.operations.start(
			{ kind: "clone", subject: cloneSubject(app.wm.current().path(), name) },
			async (operation) => {
				signal = operation.signal;
				operation.setCancellable(true);
				await held;
			},
		);
		return { id: state.id, isAborted: () => signal?.aborted === true, release: () => release() };
	};

	beforeEach(async () => {
		sandbox = createSandbox(
			{
				"A/.doc-root.yaml": docRoot("A"),
				"A/article.md": articleMd("A article"),
				"B/.doc-root.yaml": docRoot("B"),
				"B/article.md": articleMd("B article"),
				"B/docs/nested.md": articleMd("B nested"),
			},
			{ "outside/keep.txt": "outside the workspace" },
		);
		addGitRemote(join(sandbox.root, "B"), storageData("B").url);
		({ app, commands } = await startServerApp(sandbox.root));
		// A permanent remote failure exercises clone cleanup without the network retry delays.
		cloneTransport = jest.spyOn(GitStorage, "clone").mockImplementation(async ({ repositoryPath }) => {
			throw new GitError(
				GitErrorCode.RemoteRepositoryNotFoundError,
				null,
				{ repositoryPath: repositoryPath.value },
				"clone",
			);
		});
		const workspacePath = app.wm.current().path();
		reader = new PortalUser({ catalogs: { A: ["ReadCatalogContent"], B: ["ReadCatalogContent"] } });
		admin = new PortalUser({ workspace: { [workspacePath]: ["ConfigureWorkspace"] } });
	});

	afterEach(() => {
		cloneTransport?.mockRestore();
		resetServerApp();
		sandbox.dispose();
	});

	test("a reader cannot replace a catalog through storage/startClone", async () => {
		const response = await callAsPortal(
			app,
			commands,
			commands.storage.startClone,
			reader,
			{ path: "B", deleteIfExists: "true" },
			{ data: storageData("B") },
		);
		await waitForClone("B");

		expect(inWorkspace("B/article.md")).toBe(true);
		expect(response.status).toBe(403);
	});

	test("a reader cannot remove a catalog", async () => {
		const response = await callAsPortal(app, commands, commands.catalog.remove, reader, { catalogName: "B" });

		expect(inWorkspace("B/article.md")).toBe(true);
		expect(response.status).toBe(403);
	});

	test("a reader cannot drop a catalog from the portal through storage/removeCloneCatalog", async () => {
		const response = await callAsPortal(app, commands, commands.storage.removeCloneCatalog, reader, {
			catalogName: "B",
		});

		expect(app.wm.current().getAllCatalogs().has("B")).toBe(true);
		expect(response.status).toBe(403);
	});

	test("a reader cannot cancel a clone", async () => {
		const clone = goingClone("B");

		const response = await callAsPortal(app, commands, commands.operations.cancel, reader, { id: clone.id });

		expect(response.status).toBe(403);
		expect(clone.isAborted()).toBe(false);
		clone.release();
	});

	test("a signed-in user without rights cannot remove a catalog", async () => {
		const response = await callAsPortal(app, commands, commands.catalog.remove, new PortalUser({}), {
			catalogName: "B",
		});

		expect(inWorkspace("B/article.md")).toBe(true);
		expect(response.status).toBe(403);
	});

	test("an anonymous visitor cannot remove a catalog", async () => {
		const response = await callAsPortal(app, commands, commands.catalog.remove, new User(), { catalogName: "B" });

		expect(inWorkspace("B/article.md")).toBe(true);
		expect(response.status).toBe(401);
	});

	test.each([
		["an anonymous visitor", () => new User()],
		["a reader", () => reader],
	])("a refusal tells %s nothing about the server", async (_, user) => {
		const refusals = [
			await callAsPortal(app, commands, commands.catalog.remove, user(), { catalogName: "B" }),
			await callAsPortal(app, commands, commands.catalog.cloud.upload, user(), { catalogName: "A" }),
		];

		for (const { status, body } of refusals) {
			expect([401, 403]).toContain(status);
			expect(body).not.toHaveProperty("stack");
			// The technical details name the command, its status and the reason, and nothing of the server.
			const { cause } = body as { cause?: { stack: string } };
			if (cause) expect(cause.stack).toMatch(/^Command: [\w/]+\nStatus: \d+\nMessage: [^\n]+$/);
			expect(JSON.stringify(body)).not.toContain(process.cwd());
		}
	});

	test("an anonymous visitor is asked to sign in", async () => {
		const response = await callAsPortal(app, commands, commands.catalog.remove, new User(), { catalogName: "B" });

		expect(response.status).toBe(401);
		expect(response.body).toMatchObject({ message: "Войдите, чтобы выполнить это действие" });
	});

	test("a refused reader is told why", async () => {
		const response = await callAsPortal(app, commands, commands.catalog.remove, reader, { catalogName: "B" });

		expect(response.status).toBe(403);
		expect(response.body).toMatchObject({ message: "Недостаточно прав для этого действия" });
	});

	test("a desktop-only command tells the reader it is not available on the portal", async () => {
		const response = await callAsPortal(app, commands, commands.catalog.cloud.upload, reader, {
			catalogName: "A",
		});

		expect(response.status).toBe(403);
		expect(response.body).toMatchObject({
			message: "Это действие недоступно на портале документации",
			cause: { stack: expect.stringContaining("Command: catalog/cloud/upload") },
		});
	});

	test("a workspace admin removes a catalog", async () => {
		const response = await callAsPortal(app, commands, commands.catalog.remove, admin, { catalogName: "B" });

		expect(response.status).toBe(200);
		expect(inWorkspace("B")).toBe(false);
	});

	test("the admin of a DocPortal without GES removes a catalog", async () => {
		const envAdmin = new User(true, undefined, new AllPermission(), new AllPermissionMap(), new AllPermissionMap());
		const response = await callAsPortal(app, commands, commands.catalog.remove, envAdmin, { catalogName: "B" });

		expect(response.status).toBe(200);
		expect(inWorkspace("B")).toBe(false);
	});

	test("a workspace admin starts a clone into a new catalog folder", async () => {
		const response = await callAsPortal(
			app,
			commands,
			commands.storage.startClone,
			admin,
			{ path: "C" },
			{ data: storageData("C") },
		);
		await waitForClone("C");

		expect(response.status).toBe(200);
		expect(response.result).toEqual({ alreadyExist: false });
		expect(inWorkspace("C")).toBe(false);
	});

	test("an anonymous cloud upload does not open the portal to edits", async () => {
		await callAsPortal(app, commands, commands.catalog.cloud.upload, new User(), { catalogName: "A" });
		const response = await callAsPortal(app, commands, commands.item.remove, reader, {
			catalogName: "B",
			articlePath: "B/article.md",
			currentArticlePath: "B/article.md",
		});

		expect(inWorkspace("B/article.md")).toBe(true);
		expect(app.conf.isReadOnly).toBe(true);
		expect(response.status).not.toBe(200);
	});

	test.each([
		["a folder inside another catalog", "B/docs", "B/docs/nested.md"],
		["the workspace root", "", "A/article.md"],
		["the workspace root spelled as a dot", ".", "A/article.md"],
	])("a failed clone into %s leaves it on disk", async (_, path, survivor) => {
		const response = await callAsPortal(
			app,
			commands,
			commands.storage.startClone,
			admin,
			{ path },
			{ data: storageData("B") },
		);
		await waitForClone(path);

		expect(inWorkspace(survivor)).toBe(true);
		expect(response.status).not.toBe(200);
	});

	test.each([".workspace/tools", "group/plain"])("a request cannot clone into %s", async (path) => {
		const response = await callAsPortal(
			app,
			commands,
			commands.storage.startClone,
			admin,
			{ path },
			{ data: storageData("tools") },
		);
		await waitForClone(path);

		expect(response.status).toBe(500);
		expect(inWorkspace(path)).toBe(false);
	});

	test("a clone outside the workspace is refused", async () => {
		const response = await callAsPortal(
			app,
			commands,
			commands.storage.startClone,
			admin,
			{ path: "../outside" },
			{ data: storageData("outside") },
		);
		await waitForClone("../outside");

		expect(existsSync(join(sandbox.sandbox, "outside/keep.txt"))).toBe(true);
		expect(response.status).not.toBe(200);
	});

	const reclone = (user: User, path: string) =>
		callAsPortal(
			app,
			commands,
			commands.storage.startClone,
			user,
			{ path, deleteIfExists: "true" },
			{ data: storageData(path) },
		);

	const recloneFrom = (user: User, path: string, url: string) =>
		callAsPortal(
			app,
			commands,
			commands.storage.startClone,
			user,
			{ path, deleteIfExists: "true" },
			{ data: { ...storageData(path), url } },
		);

	// B came from `storageData("B").url`; A was never cloned, so it has no remote at all.
	const foreignRemotes = [
		["another repository on the same host", `${REMOTE}/evil/B.git`],
		["the same repository path on another host", "https://localhost:1/group/B.git"],
		["the same repository over plain HTTP", "http://127.0.0.1:1/group/B.git"],
	];

	test.each(foreignRemotes)("a workspace admin clones B again from %s", async (_, url) => {
		const response = await recloneFrom(admin, "B", url);
		await waitForClone("B");

		expect(response.status).toBe(200);
		expect(cloneTransport).toHaveBeenCalledTimes(1);
	});

	describe("the owner of catalog B", () => {
		let owner: PortalUser;

		beforeEach(() => {
			owner = new PortalUser({ catalogs: { B: CATALOG_OWNER } });
		});

		test("clones B again", async () => {
			const response = await reclone(owner, "B");
			await waitForClone("B");

			expect(response.status).toBe(200);
			expect(response.result).toEqual({ alreadyExist: false });
		});

		test.each(foreignRemotes)("cannot clone B again from %s", async (_, url) => {
			const response = await recloneFrom(owner, "B", url);
			await waitForClone("B");

			expect(inWorkspace("B/article.md")).toBe(true);
			expect(response.status).toBe(403);
		});

		test("removes B", async () => {
			const response = await callAsPortal(app, commands, commands.catalog.remove, owner, { catalogName: "B" });

			expect(response.status).toBe(200);
			expect(inWorkspace("B")).toBe(false);
		});

		test("cancels and drops a clone of B, but not of A", async () => {
			const cloneA = goingClone("A");
			const cloneB = goingClone("B");
			const cancelB = await callAsPortal(app, commands, commands.operations.cancel, owner, { id: cloneB.id });
			const cancelA = await callAsPortal(app, commands, commands.operations.cancel, owner, { id: cloneA.id });
			const cancelledNames = [cloneA.isAborted() && "A", cloneB.isAborted() && "B"].filter(Boolean);
			cloneA.release();
			cloneB.release();
			const dropA = await callAsPortal(app, commands, commands.storage.removeCloneCatalog, owner, {
				catalogName: "A",
			});
			const dropB = await callAsPortal(app, commands, commands.storage.removeCloneCatalog, owner, {
				catalogName: "B",
			});

			expect([cancelB.status, cancelA.status, dropA.status, dropB.status]).toEqual([200, 403, 403, 200]);
			expect(cancelledNames).toEqual(["B"]);
			expect(app.wm.current().getAllCatalogs().has("A")).toBe(true);
			expect(app.wm.current().getAllCatalogs().has("B")).toBe(false);
		});

		test("cannot remove catalog A", async () => {
			const response = await callAsPortal(app, commands, commands.catalog.remove, owner, { catalogName: "A" });

			expect(inWorkspace("A/article.md")).toBe(true);
			expect(response.status).toBe(403);
		});

		test("cannot clone a new catalog", async () => {
			const response = await callAsPortal(
				app,
				commands,
				commands.storage.startClone,
				owner,
				{ path: "C" },
				{ data: storageData("C") },
			);

			expect(response.status).toBe(403);
		});

		test.each([
			["catalog A", "A", "A/article.md"],
			["a folder inside B", "B/docs", "B/docs/nested.md"],
			["the workspace root", "", "A/article.md"],
			["the workspace root spelled as a dot", ".", "A/article.md"],
			["a folder outside the workspace", "../outside", "B/article.md"],
		])("cannot aim a clone at %s", async (_, path, survivor) => {
			const response = await reclone(owner, path);
			await waitForClone(path);

			expect(inWorkspace(survivor)).toBe(true);
			expect(existsSync(join(sandbox.sandbox, "outside/keep.txt"))).toBe(true);
			expect(response.status).toBe(403);
		});

		test("a reader of B can do none of it", async () => {
			const statuses = [
				(await reclone(reader, "B")).status,
				(
					await callAsPortal(
						app,
						commands,
						commands.storage.startClone,
						reader,
						{ path: "C" },
						{ data: storageData("C") },
					)
				).status,
				(await callAsPortal(app, commands, commands.catalog.remove, reader, { catalogName: "B" })).status,
			];

			expect(inWorkspace("B/article.md")).toBe(true);
			expect(statuses).toEqual([403, 403, 403]);
		});
	});

	describe("a catalog owner of the whole workspace", () => {
		let catalogOwner: PortalUser;

		beforeEach(() => {
			catalogOwner = new PortalUser({
				workspace: { [app.wm.current().path()]: ["ConfigureCatalog"] },
				catalogs: { A: ["ReadCatalogContent"], B: ["ReadCatalogContent"] },
			});
		});

		test("clones an existing catalog again", async () => {
			const response = await reclone(catalogOwner, "B");
			await waitForClone("B");

			expect(response.status).toBe(200);
			expect(response.result).toEqual({ alreadyExist: false });
		});

		test.each(foreignRemotes)("cannot clone an existing catalog again from %s", async (_, url) => {
			const response = await recloneFrom(catalogOwner, "B", url);
			await waitForClone("B");

			expect(inWorkspace("B/article.md")).toBe(true);
			expect(response.status).toBe(403);
		});

		test("cannot clone again a catalog that has no remote to compare with", async () => {
			const response = await reclone(catalogOwner, "A");
			await waitForClone("A");

			expect(inWorkspace("A/article.md")).toBe(true);
			expect(response.status).toBe(403);
		});

		test("removes an existing catalog", async () => {
			const response = await callAsPortal(app, commands, commands.catalog.remove, catalogOwner, {
				catalogName: "A",
			});

			expect(response.status).toBe(200);
			expect(inWorkspace("A")).toBe(false);
		});

		test("cannot clone a new catalog", async () => {
			const response = await callAsPortal(
				app,
				commands,
				commands.storage.startClone,
				catalogOwner,
				{ path: "C" },
				{ data: storageData("C") },
			);

			expect(response.status).toBe(403);
		});

		test.each([
			["a folder inside a catalog", "B/docs", "B/docs/nested.md"],
			["the workspace root", "", "A/article.md"],
			["the workspace root spelled as a dot", ".", "A/article.md"],
			["a folder outside the workspace", "../outside", "B/article.md"],
		])("cannot aim a clone at %s", async (_, path, survivor) => {
			const response = await reclone(catalogOwner, path);
			await waitForClone(path);

			expect(inWorkspace(survivor)).toBe(true);
			expect(existsSync(join(sandbox.sandbox, "outside/keep.txt"))).toBe(true);
			expect(response.status).toBe(403);
		});
	});
});

type Guarded = { path: string; query: Query; body?: unknown };

describe("commands DocPortal refuses", () => {
	let sandbox: ReturnType<typeof createSandbox>;
	let app: Application;
	let commands: CommandTree;
	let reader: PortalUser;

	beforeAll(async () => {
		sandbox = createSandbox({
			"A/.doc-root.yaml": docRoot("A"),
			"A/article.md": articleMd("A article"),
			"B/.doc-root.yaml": docRoot("B"),
			"B/article.md": articleMd("B article"),
		});
		({ app, commands } = await startServerApp(sandbox.root));
		reader = new PortalUser({ catalogs: { B: ["ReadCatalogContent"] } });
	});

	afterAll(() => {
		resetServerApp();
		sandbox.dispose();
	});

	// A catalog owner of the workspace sees these on DocPortal: repository repair, storage settings.
	const catalogOwnerCommands: Guarded[] = [
		{ path: "storage/startRecover", query: { catalogName: "B" } },
		{ path: "storage/resetFileLock", query: { catalogName: "B" } },
		{ path: "storage/init", query: { catalogName: "B" } },
		{ path: "storage/runGc", query: { catalogName: "B" } },
		{ path: "storage/lfsPrune", query: { catalogName: "B" } },
		{ path: "versionControl/lfs/updateLfsOptions", query: { catalogName: "B" } },
		{ path: "versionControl/mergeConflict/abort", query: { catalogName: "B" } },
		{ path: "versionControl/mergeConflict/resolve", query: { catalogName: "B" } },
		{ path: "enterpriseCloud/initNewCatalog", query: { repositoryName: "B" }, body: { name: "B", group: "group" } },
		{ path: "enterpriseCloud/prepareNewCatalog", query: { oldCatalogName: "B" } },
	];

	// DocPortal offers these to nobody.
	const editorCommands: Guarded[] = [
		{ path: "storage/publish", query: { catalogName: "B" } },
		{ path: "item/setPermission", query: { catalogName: "B" } },
		{ path: "versionControl/branch/create", query: { catalogName: "B", branch: "other" } },
		{ path: "versionControl/branch/delete", query: { catalogName: "B", branch: "other" } },
		{ path: "versionControl/branch/mergeInto", query: { catalogName: "B", branch: "other" } },
		{ path: "versionControl/discard", query: { catalogName: "B" } },
		{ path: "versionControl/restore", query: { catalogName: "B" }, body: { commit: "0", items: [] } },
		{ path: "versionControl/addAll", query: { catalogName: "B" } },
		{ path: "templates/removeArticleField", query: { catalogName: "B", articlePath: "B/article.md", field: "f" } },
		{ path: "templates/updateArticleField", query: { catalogName: "B", articlePath: "B/article.md", field: "f" } },
		{ path: "mergeRequests/create", query: { catalogName: "B" } },
		{ path: "mergeRequests/deleteMr", query: { catalogName: "B" } },
		{ path: "enterprise/addWorkspace", query: { oneTimeCode: "code" } },
		{ path: "enterprise/cloneCatalogs", query: {} },
		{ path: "enterprise/modules/set", query: { path: "workspace" } },
		{ path: "enterpriseCloud/addWorkspace", query: {} },
		{ path: "enterpriseCloud/switchOrganization", query: {} },
		{ path: "enterpriseCloud/enableCloud", query: {} },
		{ path: "enterpriseCloud/disableCloud", query: {} },
		{ path: "settings/reset", query: { level: "workspace" }, body: { keys: ["general.language"] } },
		{ path: "search/resetSearchData", query: {} },
		{ path: "versionControl/branch/abortCheckoutState", query: { catalogName: "B" } },
		{ path: "storage/getAllSyncCount", query: { fetch: "true", resetSyncCount: "true" } },
		{ path: "storage/getAllSyncableWorkspaces", query: {}, body: ["workspace"] },
		{ path: "article/features/getEditorContent", query: { catalogName: "B", articlePath: "B/article.md" } },
		{
			path: "article/property/update",
			query: { catalogName: "B", articlePath: "B/article.md", propertyName: "p" },
		},
		{ path: "article/property/set", query: { catalogName: "B", articlePath: "B/article.md", propertyName: "p" } },
		{ path: "article/property/move", query: { catalogName: "B", articlePath: "B/article.md", propertyName: "p" } },
		{ path: "versionControl/diff/getDiffTree", query: { catalogName: "B" } },
		{ path: "versionControl/diff/getDiffItemContent", query: { catalogName: "B", filePath: "article.md" } },
		{ path: "versionControl/diff/getArticleDiff", query: { catalogName: "B", articlePath: "B/article.md" } },
		{ path: "versionControl/revision/getRevisions", query: { catalogName: "B" } },
		{
			path: "versionControl/revision/getRevisionPathname",
			query: { catalogName: "B", articlePath: "B/article.md" },
		},
		{ path: "versionControl/getCommitAuthors", query: { catalogName: "B" } },
		{ path: "versionControl/getCommitRange", query: { catalogName: "B" } },
		{ path: "versionControl/fileStatus", query: { catalogName: "B", articlePath: "B/article.md" } },
		{ path: "page/getScopedPageDataByArticleData", query: { catalogName: "B", articlePath: "B/article.md" } },
		{ path: "page/getScopedPageDataByCatalog", query: { catalogName: "B" } },
	];

	const reaches = async (user: User, { path, query, body }: Guarded) => {
		const command = findCommand(commands, path);
		const run = jest.spyOn(command, "do").mockResolvedValue(undefined);
		await callAsPortal(app, commands, command, user, query, body);
		const reached = run.mock.calls.length > 0;
		run.mockRestore();
		return reached;
	};

	test.each([...catalogOwnerCommands, ...editorCommands])("a reader does not reach $path", async (guarded) => {
		expect(await reaches(reader, guarded)).toBe(false);
	});

	test.each(catalogOwnerCommands)("a catalog owner reaches $path", async (guarded) => {
		const workspacePath = app.wm.current().path();
		const catalogOwner = new PortalUser({
			workspace: { [workspacePath]: ["ConfigureCatalog"] },
			catalogs: { B: ["ReadCatalogContent"] },
		});

		expect(await reaches(catalogOwner, guarded)).toBe(true);
	});

	test.each(catalogOwnerCommands)("the owner of catalog B alone does not reach $path on B", async (guarded) => {
		const ownerOfB = new PortalUser({ catalogs: { B: CATALOG_OWNER } });

		expect(await reaches(ownerOfB, guarded)).toBe(false);
	});

	test.each(editorCommands)("even a DocPortal admin does not reach $path", async (guarded) => {
		const envAdmin = new User(true, undefined, new AllPermission(), new AllPermissionMap(), new AllPermissionMap());

		expect(await reaches(envAdmin, guarded)).toBe(false);
	});

	describe("storage/sync", () => {
		const syncB: Guarded = { path: "storage/sync", query: { catalogName: "B" } };
		const syncA: Guarded = { path: "storage/sync", query: { catalogName: "A" } };

		test("the owner of catalog B reaches storage/sync on B, but not on A", async () => {
			const workspacePath = app.wm.current().path();
			const ownerOfB = new PortalUser({
				workspace: {
					[workspacePath]: ["ReadWorkspace", "EditCatalog", "EditCatalogContent", "ReadCatalogContent"],
				},
				catalogs: {
					A: ["EditCatalog", "EditCatalogContent", "ReadCatalogContent"],
					B: CATALOG_OWNER,
				},
			});

			expect(await reaches(ownerOfB, syncB)).toBe(true);
			expect(await reaches(ownerOfB, syncA)).toBe(false);
		});

		test("a workspace-wide catalog owner reaches storage/sync on B", async () => {
			const workspacePath = app.wm.current().path();
			const workspaceCatalogOwner = new PortalUser({
				workspace: { [workspacePath]: ["ConfigureCatalog"] },
				catalogs: { B: ["ReadCatalogContent"] },
			});

			expect(await reaches(workspaceCatalogOwner, syncB)).toBe(true);
		});

		test("a workspace admin reaches storage/sync on B", async () => {
			const workspacePath = app.wm.current().path();
			const workspaceAdmin = new PortalUser({
				workspace: { [workspacePath]: ["ConfigureWorkspace"] },
			});

			expect(await reaches(workspaceAdmin, syncB)).toBe(true);
		});

		test("an editor, a reader, and an anonymous visitor do not reach storage/sync on B", async () => {
			const workspacePath = app.wm.current().path();
			const editor = new PortalUser({
				workspace: {
					[workspacePath]: ["ReadWorkspace", "EditCatalog", "EditCatalogContent", "ReadCatalogContent"],
				},
				catalogs: { B: ["EditCatalog", "EditCatalogContent", "ReadCatalogContent"] },
			});

			expect(await reaches(editor, syncB)).toBe(false);
			expect(await reaches(reader, syncB)).toBe(false);
			expect(await reaches(new User(), syncB)).toBe(false);
		});
	});

	// The branch panel lists the branches through reset before a reader switches the branch.
	test("a reader reaches versionControl/branch/reset", async () => {
		expect(await reaches(reader, { path: "versionControl/branch/reset", query: { catalogName: "B" } })).toBe(true);
	});

	test.each([
		"subscriptions",
		"channels",
		"broadcast/availability",
		"broadcast/articles",
		"broadcast/groups",
		"broadcast/users",
		"broadcast/preview",
		"broadcast/send",
	])("notification authoring is unavailable on the portal: %s", async (path) => {
		const command = findCommand(commands, `enterprise/notifications/${path}`);
		expect(command).toBeDefined();
		const owner = new PortalUser({ catalogs: { B: CATALOG_OWNER } });
		const admin = new User(true, undefined, new AllPermission(), new AllPermissionMap(), new AllPermissionMap());
		for (const user of [reader, owner, admin]) {
			const response = await callAsPortal(
				app,
				commands,
				command,
				user,
				{ catalogName: "B", path: "B/article.md" },
				{},
			);
			expect(response.status).toBe(403);
		}
	});

	// The agent commands carry no desktop-mode guard: on a portal, the portal command list decides which of them run.
	test("the portal runs only the agent chat commands", () => {
		const agentCommands = collectCommands(commands.agent);
		const chatCommands = [
			"agent/docportal/healthcheck",
			"agent/message/queue/push",
			"agent/message/queue/remove",
			"agent/message/retry",
			"agent/message/send",
			"agent/session/cancel",
			"agent/session/create",
			"agent/session/delete",
			"agent/session/draft",
			"agent/session/saveDraft",
			"agent/session/state",
			"agent/skills/list",
		];

		expect(
			agentCommands
				.map((command) => command.path)
				.filter(isPortalCommandAllowed)
				.sort(),
		).toEqual(chatCommands);
	});
});
