import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { EventHandlerCollection } from "@core/Event/EventHandlerProvider";
import Path from "@core/FileProvider/Path/Path";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import { getReadableErrorText } from "@ext/git/core/GitCommands/errors/logic/getGitErrorText";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import * as nativeGit from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import User from "@ext/security/logic/User/User";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import type { CatalogSource, Workspace } from "@ext/workspace/Workspace";

const KIT = { path: new Path(".workspace/kit"), name: "shared-kit" };
const EMAIL = "user@test.test";
const SERVER = "localhost:8174";

const sourceData = {
	sourceType: SourceType.gitLab,
	domain: SERVER,
	protocol: "http",
	token: "secret-token",
	userEmail: EMAIL,
	userName: "user",
};

const source = (repositoryName: string): CatalogSource => ({
	sourceName: SERVER,
	sourceType: SourceType.gitLab,
	group: "",
	repositoryName,
	branch: "master",
});

class Registrant implements EventHandlerCollection {
	constructor(private _workspace: Workspace) {}

	mount() {
		this._workspace.events.on("on-entries-read", async ({ mutableEntries }) => {
			await this._workspace.registerCatalog(mutableEntries, KIT);
		});
	}
}

/** What a user may read: no call arguments, no credentials, no markup, and no address unless the error is about it. */
const expectReadable = (text: string, { namesAddress = false } = {}) => {
	expect(text).toMatch(/\S/);
	const leaks = ["Args", EMAIL, "secret-token", "<", "cancelToken", ...(namesAddress ? [] : [SERVER])];
	for (const leak of leaks) expect(text).not.toContain(leak);
};

let root: string;
let app: Application;
let ctx: Context;

const workspace = () => app.wm.current();

describe("The error of a clone that failed", () => {
	beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-clone-error-"));
		process.env.ROOT_PATH = root;
		for (const [path, content] of [["docs/.doc-root.yaml", "title: Docs\n"]]) {
			mkdirSync(dirname(join(root, path)), { recursive: true });
			writeFileSync(join(root, path), content);
		}
		delete global.app;
		app = await getApp();
		ctx = { ...(await app.contextFactory.fromWeb({ language: "ru" })), user: new User() };
		Reflect.set(app.wm, "_onInit", (ws: Workspace) => [new Registrant(ws)]);
		await app.wm.setWorkspace(workspace().path());
	});

	beforeEach(() => {
		jest.spyOn(app.rp, "getSourceData").mockReturnValue(sourceData as never);
	});

	afterEach(() => jest.restoreAllMocks());

	afterAll(async () => {
		await RepositoryProvider.resetRepo();
		rmSync(root, { recursive: true, force: true });
		delete global.app;
	});

	test("of a repository the server does not have reads as text a user may see, and says what failed", async () => {
		const result = await workspace().cloneCatalog({
			...KIT,
			source: source("does-not-exist"),
			credentials: { ctx },
		});

		// The one error that names the address: it is the repository the reader should check.
		expectReadable("error" in result && result.error, { namesAddress: true });
		expect("error" in result && result.error).toContain("does-not-exist.git");
		expect(result).toMatchObject({ ok: false, code: GitErrorCode.RemoteRepositoryNotFoundError });
	});

	test("of a refusal libgit2 reports with its call arguments reads without them", async () => {
		jest.spyOn(nativeGit, "clone").mockRejectedValue(
			new LibGit2Error("git (clone, 1, 34, 401)", "Unauthorized", 1, 34, 401, "clone", {
				creds: { authorName: EMAIL, authorEmail: EMAIL, accessToken: "secret-token" },
				opts: { to: join(root, ".workspace/kit"), url: `http://${SERVER}/kit.git`, cancelToken: 7 },
			}),
		);

		const result = await workspace().cloneCatalog({ ...KIT, source: source("kit"), credentials: { ctx } });

		expectReadable("error" in result && result.error);
		expect(result).toMatchObject({ ok: false, code: GitErrorCode.NotAuthorizedError });
	});
});

describe("Readable error text", () => {
	const fallback = "Could not load";

	test("of an error that lost its class on the way keeps libgit2's text and drops the arguments", () => {
		expect(getReadableErrorText({ message: `Unauthorized\nArgs: {"creds":"${EMAIL}"}` }, fallback)).toBe(
			"Unauthorized",
		);
		expect(getReadableErrorText({ reason: "remote hung up", message: "remote hung up\nArgs: {}" }, fallback)).toBe(
			"remote hung up",
		);
	});

	test("of an error written for the HTML error modal is plain text", () => {
		expect(getReadableErrorText(new DefaultError("Repository <a href='http://x'>kit</a> is gone"), fallback)).toBe(
			"Repository kit is gone",
		);
	});

	test("of any other error is its own text without the call arguments, or the fallback when it has none", () => {
		expect(
			getReadableErrorText(new Error(`Exists: target path exists;\nargs: {"to":"/home/${EMAIL}"}`), fallback),
		).toBe("Exists: target path exists");
		expect(getReadableErrorText(new Error(""), fallback)).toBe(fallback);
		expect(getReadableErrorText(null, fallback)).toBe(fallback);
	});
});
