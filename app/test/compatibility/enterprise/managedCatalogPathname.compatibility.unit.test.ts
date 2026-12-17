import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import { toManagedStoragePathname } from "../../../../core/extensions/enterprise/pathname/toManagedStoragePathname";
import { managedCatalogPathname as serverPathname } from "../../../../services/core/Logic/AvailableCatalogs/managedCatalogPathname";

const CLOUD_HOST = "org01.cloud.gram.ax";
const cloudWorkspace = { enterpriseCloud: { url: `https://${CLOUD_HOST}` } };

// How the client names a loaded catalog: `BaseCatalog.getPathname` resolved by `ManagedStoragePathnameResolver`.
const clientPathname = (repo: string, branch: string) => {
	const name = repo.split("/").pop();
	const pathname = RouterPathProvider.getPathname({
		sourceName: CLOUD_HOST,
		group: repo.split("/").slice(0, -1).join("/"),
		repo: name,
		refname: branch,
		catalogName: name,
	}).value;
	return toManagedStoragePathname(cloudWorkspace, CLOUD_HOST, pathname);
};

describe("managedCatalogPathname on the server", () => {
	it.each([
		["gramax-test/editor", "master"],
		["gramax-cloud/org01/ws01/api-guide", "main"],
		["gramax-test/editor", "feature/new menu"],
	])("names the %s catalog on branch %s as the client does", (repo, branch) => {
		const name = repo.split("/").pop();

		expect(serverPathname({ repo, name, branch })).toBe(clientPathname(repo, branch));
	});
});
