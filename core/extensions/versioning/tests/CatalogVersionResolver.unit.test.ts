import type { AppConfig } from "@app/config/AppConfig";
import { createEventEmitter } from "@core/Event/EventEmitter";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type Repository from "@ext/git/core/Repository/Repository";
import type { RepositoryEvents } from "@ext/git/core/Repository/Repository";
import CatalogVersionResolver from "@ext/versioning/events/CatalogVersionResolver";
import type { Workspace, WorkspaceEvents } from "@ext/workspace/Workspace";

// biome-ignore lint/style/useNamingConvention: spies on the private method
type Updatable = { _updateCatalog: (catalog: Catalog) => Promise<void> };

const makeRepository = () => ({ events: createEventEmitter<RepositoryEvents>() });

const makeCatalog = (name: string, repo: ReturnType<typeof makeRepository>) =>
	({ name, repo: repo as unknown as Repository, props: {} }) as unknown as Catalog;

const mountResolver = () => {
	const events = createEventEmitter<WorkspaceEvents>();
	const resolver = new CatalogVersionResolver(
		{ events } as unknown as Workspace,
		{
			versioning: { enabled: true },
		} as AppConfig,
	);
	resolver.mount();

	const updated: string[] = [];
	jest.spyOn(resolver as unknown as Updatable, "_updateCatalog").mockImplementation(async (catalog) => {
		updated.push(catalog.name);
	});

	const addCatalog = (catalog: Catalog) => events.emit("add-catalog", { catalog });
	return { updated, addCatalog };
};

const sync = (repo: ReturnType<typeof makeRepository>) =>
	repo.events.emit("sync", {} as Parameters<RepositoryEvents["sync"]>[0]);

describe("CatalogVersionResolver", () => {
	test("после перезагрузки каталога sync репозитория обновляет только текущий экземпляр каталога", async () => {
		const { updated, addCatalog } = mountResolver();

		// Workspace._reloadCatalog re-adds a freshly read catalog with the same repository instance
		const repo = makeRepository();
		await addCatalog(makeCatalog("first", repo));
		await addCatalog(makeCatalog("second", repo));
		await addCatalog(makeCatalog("third", repo));
		updated.length = 0;

		await sync(repo);

		expect(updated).toEqual(["third"]);
	});

	test("каталоги с разными репозиториями обновляются каждый по своему sync", async () => {
		const { updated, addCatalog } = mountResolver();

		const repoA = makeRepository();
		const repoB = makeRepository();
		await addCatalog(makeCatalog("a", repoA));
		await addCatalog(makeCatalog("b", repoB));
		updated.length = 0;

		await sync(repoA);
		await sync(repoB);

		expect(updated).toEqual(["a", "b"]);
	});
});
