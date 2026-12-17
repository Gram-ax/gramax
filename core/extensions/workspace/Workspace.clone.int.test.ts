import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import startClone from "@app/commands/storage/startClone";
import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { EventHandlerCollection } from "@core/Event/EventHandlerProvider";
import Path from "@core/FileProvider/Path/Path";
import { Catalog } from "@core/FileStructue/Catalog/Catalog";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import t from "@ext/localization/locale/translate";
import AllPermission from "@ext/security/logic/Permission/AllPermission";
import AllPermissionMap from "@ext/security/logic/PermissionMap/AllPermissionMap";
import User from "@ext/security/logic/User/User";
import { InvalidSourceData } from "@ext/storage/logic/SourceDataProvider/error/InvalidSourceData";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import type { CatalogSource, Workspace } from "@ext/workspace/Workspace";
import { waitFor } from "@testing-library/react";

const KIT = { path: new Path(".workspace/kit"), name: "shared-kit" };
const PLAIN = { path: new Path("group/plain"), name: "plain" };
const RESERVED_ERROR = "This name belongs to the shared kit";

const sourceData = {
	sourceType: SourceType.gitHub,
	domain: "localhost:8174",
	protocol: "http",
	token: "",
	userEmail: "test@test.test",
	userName: "test",
};

const source = (repositoryName: string): CatalogSource => ({
	sourceName: "localhost:8174",
	sourceType: SourceType.gitHub,
	group: "",
	repositoryName,
	branch: "master",
});

class Registrant implements EventHandlerCollection {
	constructor(private _workspace: Workspace) {}

	mount() {
		this._workspace.events.on("on-entries-read", async ({ mutableEntries }) => {
			await this._workspace.registerCatalog(mutableEntries, { ...KIT, props: { hidden: true } });
			await this._workspace.registerCatalog(mutableEntries, PLAIN);
			this._workspace.reserveCatalogName(KIT.name, () => RESERVED_ERROR);
		});
	}
}

let root: string;
let app: Application;
let ctx: Context;

const workspace = () => app.wm.current();
const onDisk = (path: string) => existsSync(join(root, path));

describe("Cloning a catalog into a folder under an explicit name", () => {
	beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-clone-"));
		process.env.ROOT_PATH = root;
		for (const [path, content] of [
			["docs/.doc-root.yaml", "title: Docs\n"],
			["docs/a.md", "# A\n"],
			["group/plain/.doc-root.yaml", "title: Plain\n"],
			["group/plain/a.md", "# A\n"],
		]) {
			mkdirSync(dirname(join(root, path)), { recursive: true });
			writeFileSync(join(root, path), content);
		}

		app = await getApp();
		// The workspace's own user, as on a desktop: CI sets GES_URL, whose anonymous user would read nothing, and the
		// tests run as a portal, where replacing a catalog takes the right to configure it.
		const owner = new User(false, undefined, new AllPermission(), new AllPermissionMap(), new AllPermissionMap());
		ctx = { ...(await app.contextFactory.fromWeb({ language: "ru" })), user: owner };
		Reflect.set(app.wm, "_onInit", (ws: Workspace) => [new Registrant(ws)]);
		await app.wm.setWorkspace(workspace().path());
		jest.spyOn(app.rp, "getSourceData").mockReturnValue(sourceData as never);
	});

	afterAll(async () => {
		await RepositoryProvider.resetRepo();
		rmSync(root, { recursive: true, force: true });
		delete global.app;
	});

	test("reports an unreachable repository with its text and leaves nothing behind", async () => {
		const result = await workspace().cloneCatalog({
			...KIT,
			source: source("does-not-exist"),
			credentials: { ctx },
		});

		expect(result).toEqual({
			ok: false,
			error: expect.stringMatching(/\S/),
			code: GitErrorCode.RemoteRepositoryNotFoundError,
		});
		expect(onDisk(".workspace/kit")).toBe(false);
		expect(workspace().getAllCatalogs().get(KIT.name).basePath.value).toBe(".workspace/kit");
	});

	test("clones with the server's credentials only when they are configured", async () => {
		const result = await workspace().cloneCatalog({
			...KIT,
			source: source("remoteRep"),
			credentials: { server: true },
		});

		expect(result).toEqual({
			ok: false,
			error: t("catalog.error.no-source-data").replace("{{source}}", "localhost:8174"),
		});
		expect(onDisk(".workspace/kit")).toBe(false);
	});

	test("clones with the webhook token on a portal that updates its catalogs by webhook alone", async () => {
		const saved = { webhook: process.env.WEBHOOK_TOKEN, autoPull: process.env.AUTO_PULL_TOKEN };
		process.env.WEBHOOK_TOKEN = "webhook-token";
		delete process.env.AUTO_PULL_TOKEN;
		const clone = jest.spyOn(app.rp, "clone").mockResolvedValue({ status: "cancelled" });
		try {
			await workspace().cloneCatalog({ ...KIT, source: source("remoteRep"), credentials: { server: true } });

			expect(clone).toHaveBeenCalledTimes(1);
			const { domain, token } = clone.mock.calls[0][3].source as GitSourceData;
			expect({ domain, token }).toEqual({ domain: "localhost:8174", token: "webhook-token" });
		} finally {
			clone.mockRestore();
			for (const [name, value] of [
				["WEBHOOK_TOKEN", saved.webhook],
				["AUTO_PULL_TOKEN", saved.autoPull],
			] as const)
				if (value === undefined) delete process.env[name];
				else process.env[name] = value;
		}
	});

	test("reports a rejected server token as an authorization failure", async () => {
		const env = jest.replaceProperty(process, "env", { ...process.env, AUTO_PULL_TOKEN: "rejected-token" });
		const clone = jest.spyOn(app.rp, "clone").mockResolvedValue({
			status: "error",
			error: new InvalidSourceData("localhost:8174"),
		});
		try {
			const result = await workspace().cloneCatalog({
				...KIT,
				source: source("remoteRep"),
				credentials: { server: true },
			});

			expect(result).toMatchObject({ ok: false, code: GitErrorCode.NotAuthorizedError });
			expect(onDisk(".workspace/kit")).toBe(false);
		} finally {
			clone.mockRestore();
			env.restore();
		}
	});

	test("resolves once the catalog is cloned and in the workspace", async () => {
		const result = await workspace().cloneCatalog({ ...KIT, source: source("remoteRep"), credentials: { ctx } });

		expect(result).toEqual({ ok: true });
		expect(onDisk(".workspace/kit/.git")).toBe(true);
		const catalog = workspace().getAllCatalogs().get(KIT.name);
		expect(catalog).toBeInstanceOf(Catalog);
		expect(catalog.basePath.value).toBe(".workspace/kit");
		expect(catalog.props.hidden).toBe(true);
		expect(await catalog.repo.gvc.getCurrentBranchName()).toBe("master");
	});

	test("refuses a folder that is taken and keeps what is there", async () => {
		const before = readdirSync(join(root, ".workspace/kit")).sort();

		const result = await workspace().cloneCatalog({ ...KIT, source: source("remoteRep"), credentials: { ctx } });

		expect(result).toEqual({
			ok: false,
			error: t("catalog.error.folder-taken").replace("{{path}}", ".workspace/kit"),
		});
		expect(readdirSync(join(root, ".workspace/kit")).sort()).toEqual(before);
	});

	test("refuses a name another catalog holds, whatever its case, and keeps that catalog", async () => {
		const result = await workspace().cloneCatalog({
			path: new Path("DOCS"),
			name: "DOCS",
			source: source("remoteRep"),
			credentials: { ctx },
		});

		expect(result).toEqual({ ok: false, error: t("catalog.error.already-exist") });
		expect(onDisk("docs/a.md")).toBe(true);
		expect(workspace().getAllCatalogs().get("docs").basePath.value).toBe("docs");
	});

	test("refuses a reserved name with the reserver's text", async () => {
		const result = await workspace().cloneCatalog({
			path: new Path("Shared-Kit"),
			name: "Shared-Kit",
			source: source("remoteRep"),
			credentials: { ctx },
		});

		expect(result).toEqual({ ok: false, error: RESERVED_ERROR });
		expect(onDisk("Shared-Kit/.git")).toBe(false);
	});

	test("clones a registered catalog again into its own folder when asked by its name", async () => {
		Reflect.set(startClone, "_app", app);
		const data = { source: sourceData, group: "", name: "remoteRep" } as never;

		await startClone.do({ ctx, path: new Path(KIT.name), data, branch: "master", deleteIfExists: true });

		await waitFor(
			() => {
				const catalog = workspace().getAllCatalogs().get(KIT.name);
				expect(catalog).toBeInstanceOf(Catalog);
				expect(catalog.props.isCloning).toBeFalsy();
			},
			{ timeout: 20_000 },
		);
		expect(onDisk(".workspace/kit/.git")).toBe(true);
		expect(workspace().getAllCatalogs().get(KIT.name).basePath.value).toBe(".workspace/kit");
		expect(onDisk(KIT.name)).toBe(false);
	});

	test("clones no other repository into a registered catalog's folder when asked by its name", async () => {
		Reflect.set(startClone, "_app", app);
		const data = { source: sourceData, group: "", name: "otherRep" } as never;

		await expect(
			startClone.do({ ctx, path: new Path(KIT.name), data, branch: "master", deleteIfExists: true }),
		).rejects.toThrow(RESERVED_ERROR);
		expect(onDisk(".workspace/kit/.git")).toBe(true);
		expect(workspace().getAllCatalogs().get(KIT.name)).toBeInstanceOf(Catalog);
	});

	test("clones into no dot or service folder and none holding a registered catalog, and keeps them", async () => {
		Reflect.set(startClone, "_app", app);
		const refusals = [
			[".workspace", t("catalog.error.unreadable-name")],
			[".storage", t("catalog.error.unreadable-name")],
			["group", t("catalog.error.already-exist")],
		];

		for (const [name, error] of refusals) {
			const data = { source: sourceData, group: "", name } as never;
			await expect(startClone.do({ ctx, path: new Path(name), data, branch: "master" })).rejects.toThrow(error);
		}
		expect(onDisk(".workspace/kit/.git")).toBe(true);
		expect(onDisk("group/plain/a.md")).toBe(true);
		expect(workspace().getAllCatalogs().has(".workspace")).toBe(false);
	});

	test("clones no other repository in place of a registered catalog whose name is not reserved", async () => {
		Reflect.set(startClone, "_app", app);
		const data = { source: sourceData, group: "", name: "otherRep" } as never;

		await expect(
			startClone.do({ ctx, path: new Path(PLAIN.name), data, branch: "master", deleteIfExists: true }),
		).rejects.toThrow(t("catalog.error.already-exist"));
		expect(onDisk("group/plain/a.md")).toBe(true);
		expect(onDisk(PLAIN.name)).toBe(false);
		expect(workspace().getAllCatalogs().get(PLAIN.name).basePath.value).toBe("group/plain");
	});
});
