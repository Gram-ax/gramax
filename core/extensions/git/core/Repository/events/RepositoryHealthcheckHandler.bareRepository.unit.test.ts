import Path from "@core/FileProvider/Path/Path";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import { healthcheckEvents } from "@ext/git/core/GitCommands/errors/HealthcheckEvents";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import BareRepository from "@ext/git/core/Repository/BareRepository";
import RepositoryHealthcheckHandler from "@ext/git/core/Repository/events/RepositoryHealthcheckHandler";
import type RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import type { Workspace } from "@ext/workspace/Workspace";

const branchNotFound = () =>
	new GitError(GitErrorCode.CurrentBranchNotFoundError, null, { repositoryPath: "catalog" }, "branch");

const setup = (repo: object) => {
	const catalog = { repo, setRepository: jest.fn() };
	const workspace = {
		path: () => "/workspace",
		getFileProvider: () => ({}),
		getBaseCatalogByPath: () => ({ name: "catalog", upgrade: () => null }),
		getContextlessCatalog: async () => catalog,
	} as unknown as Workspace;
	const rp = { getRepositoryByPath: jest.fn(async () => ({ broken: true })) } as unknown as RepositoryProvider;
	new RepositoryHealthcheckHandler(workspace, rp).mount();
	return catalog;
};

describe("RepositoryHealthcheckHandler", () => {
	// The emitter is module-wide, so each test's subscription is dropped before the next one mounts.
	const tokens: ReturnType<typeof healthcheckEvents.on>[] = [];
	const on = healthcheckEvents.on.bind(healthcheckEvents);
	jest.spyOn(healthcheckEvents, "on").mockImplementation((...args: Parameters<typeof on>) => {
		const token = on(...args);
		tokens.push(token);
		return token;
	});
	afterEach(() => {
		for (const token of tokens.splice(0)) healthcheckEvents.off(token);
	});

	it("leaves a bare repository with a pruned branch to repair itself", async () => {
		const catalog = setup(Object.create(BareRepository.prototype));

		await healthcheckEvents.emit("healthcheck-failed", { repoPath: "/workspace/catalog", error: branchNotFound() });

		expect(catalog.setRepository).not.toHaveBeenCalled();
	});

	it("still breaks a bare repository on any other failure", async () => {
		const catalog = setup(
			Object.defineProperties(Object.create(BareRepository.prototype), {
				path: { value: new Path("catalog") },
				gvc: { value: { healthcheck: jest.fn(async () => {}) } },
			}),
		);

		await healthcheckEvents.emit("healthcheck-failed", {
			repoPath: "/workspace/catalog",
			error: new Error("object not found"),
		});

		expect(catalog.setRepository).toHaveBeenCalled();
	});

	it("breaks a working-copy repository whose branch cannot be read", async () => {
		const catalog = setup({ path: "catalog" });

		await healthcheckEvents.emit("healthcheck-failed", { repoPath: "/workspace/catalog", error: branchNotFound() });

		expect(catalog.setRepository).toHaveBeenCalled();
	});
});
