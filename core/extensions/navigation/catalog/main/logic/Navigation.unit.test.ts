import ApplicationCache from "@app/cache/ApplicationCache";
import Path from "@core/FileProvider/Path/Path";
import type { ReadonlyBaseCatalog, ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type { Item } from "@core/FileStructue/Item/Item";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import EnterpriseUser from "@ext/enterprise/EnterpriseUser";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import Permission from "@ext/security/logic/Permission/Permission";
import StrictPermissionMap from "@ext/security/logic/PermissionMap/StrictPermissionMap";
import SecurityRules from "@ext/security/logic/SecurityRules";
import { addScopeToPath } from "@ext/versioning/addScopeToPath";
import Navigation from "./Navigation";

const article = (path: string, title: string): Item =>
	({
		type: ItemType.article,
		props: {},
		ref: { path: new Path(path), storageId: "storage" },
		getTitle: () => title,
		getFileName: () => new Path(path).nameWithExtension,
	}) as unknown as Item;

const createCatalog = (): ReadonlyCatalog => {
	const root = { folderPath: new Path("docs") };
	const items = [article("docs/first.md", "First"), article("docs/second.md", "Second")];

	return {
		name: "docs",
		getRootCategory: () => root,
		getRootCategoryPath: () => root.folderPath,
		getCategoryItems: () => items,
		getPathname: async (item: Item) => `/${item.ref.path.value}`,
	} as unknown as ReadonlyCatalog;
};

describe("Navigation cache", () => {
	it("builds the base tree once and applies the current article to every response", async () => {
		const cache = new ApplicationCache();
		const options = {
			cache,
			contextKey: "same-context",
			workspacePath: "/workspace",
		};
		const firstNavigation = new Navigation(options);
		const secondNavigation = new Navigation(options);
		let baseBuilds = 0;
		let completedBuilds = 0;
		firstNavigation.events.on("before-build-nav-tree", () => {
			baseBuilds++;
		});
		secondNavigation.events.on("before-build-nav-tree", () => {
			baseBuilds++;
		});
		firstNavigation.events.on("built-nav-tree", () => {
			completedBuilds++;
		});
		secondNavigation.events.on("built-nav-tree", () => {
			completedBuilds++;
		});
		const docs = createCatalog();

		const first = await firstNavigation.getCatalogNav(docs, "docs/first.md");
		const second = await secondNavigation.getCatalogNav(docs, "docs/second.md");

		expect(first.map((item) => item.isCurrentLink)).toEqual([true, false]);
		expect(second.map((item) => item.isCurrentLink)).toEqual([false, true]);
		expect(baseBuilds).toBe(1);
		expect(completedBuilds).toBe(2);
	});

	it("ignores navigation cached by a request that resolved the version before sync", async () => {
		const cache = new ApplicationCache();
		const workspacePath = "/workspace";
		const nav = new Navigation({ cache, contextKey: "reader", workspacePath });
		const version = (title: string) => {
			const catalog = {
				...createCatalog(),
				name: addScopeToPath("docs", "feature/foo"),
				props: { resolvedVersion: { kind: "branch", name: "feature/foo", encodedName: "feature%2Ffoo" } },
				getCategoryItems: jest.fn(() => [article("docs/page.md", title)]),
			};
			// Requests use different contextual wrappers around the same loaded catalog.
			const wrap = () => ({ ...catalog, deref: catalog }) as unknown as ReadonlyCatalog;
			return { wrap, getCategoryItems: catalog.getCategoryItems };
		};
		const beforeSync = version("Old menu");
		const delayedRequestCatalog = beforeSync.wrap();
		await nav.getCatalogNav(delayedRequestCatalog, "");

		cache.invalidateCatalog({ workspacePath, catalogName: "docs" });
		const afterSync = version("Fresh menu");
		expect((await nav.getCatalogNav(delayedRequestCatalog, "")).map((link) => link.title)).toEqual(["Old menu"]);
		expect((await nav.getCatalogNav(afterSync.wrap(), "")).map((link) => link.title)).toEqual(["Fresh menu"]);
		expect((await nav.getCatalogNav(afterSync.wrap(), "")).map((link) => link.title)).toEqual(["Fresh menu"]);
		expect(afterSync.getCategoryItems).toHaveBeenCalledTimes(1);
	});

	it("shares the base tree while applying permissions for every request", async () => {
		const cache = new ApplicationCache();
		const options = {
			cache,
			contextKey: "shared-context",
			workspacePath: "/workspace",
		};
		const deniedNavigation = new Navigation(options);
		const allowedNavigation = new Navigation(options);
		const deniedUser = new EnterpriseUser();
		const allowedUser = new EnterpriseUser(
			false,
			undefined,
			undefined,
			undefined,
			new StrictPermissionMap({ docs: new Permission("secret") }),
		);
		new SecurityRules(deniedUser, deniedNavigation).mount();
		new SecurityRules(allowedUser, allowedNavigation).mount();
		const restricted = article("docs/restricted.md", "Restricted");
		Object.defineProperty(restricted, "neededPermission", { value: new Permission("secret") });
		const root = { folderPath: new Path("docs") };
		const catalog = {
			name: "docs",
			getRootCategory: () => root,
			getRootCategoryPath: () => root.folderPath,
			getCategoryItems: () => [restricted],
			getPathname: async (item: Item) => `/${item.ref.path.value}`,
		} as unknown as ReadonlyCatalog;

		await expect(deniedNavigation.getCatalogNav(catalog, "")).resolves.toEqual([]);
		await expect(allowedNavigation.getCatalogNav(catalog, "")).resolves.toHaveLength(1);
	});
});

describe("A catalog link", () => {
	const linkOf = (repo: object, props: { isCloning?: boolean } = {}) =>
		new Navigation().getCatalogLink({
			name: "docs",
			props,
			repo,
			getPathname: async () => "docs",
		} as unknown as ReadonlyBaseCatalog);

	const brokenBy = (message: string, storage: object = null): BrokenRepository => {
		const repo: BrokenRepository = Object.create(BrokenRepository.prototype).withError(new Error(message));
		return Object.defineProperty(repo, "storage", { value: storage });
	};

	const statusOf = async (repo: object, props: { isCloning?: boolean } = {}) => (await linkOf(repo, props)).status;

	it("is ready while its repository opens and has remote storage", async () => {
		expect(await statusOf({ storage: {} })).toBe("ready");
	});

	it("is cloning while the catalog is cloning, whatever its repository", async () => {
		expect(await statusOf({ storage: null }, { isCloning: true })).toBe("cloning");
		expect(await statusOf(brokenBy('{ "cmd": "clone" }'), { isCloning: true })).toBe("cloning");
		expect(await statusOf(brokenBy("repository not found"), { isCloning: true })).toBe("cloning");
	});

	it("has a failed clone when its repository broke on clone", async () => {
		expect(await statusOf(brokenBy('{ "cmd": "clone" }'))).toBe("clone-failed");
	});

	it("is unpublished while its repository has no remote storage", async () => {
		expect(await statusOf({ storage: null })).toBe("unpublished");
	});

	it("is unpublished while its folder has no git and so opens as a broken repository", async () => {
		expect(await statusOf(brokenBy("repository not found"))).toBe("unpublished");
	});

	it("is broken when its repository has storage but does not open", async () => {
		expect(await statusOf(brokenBy("repository not found", {}))).toBe("broken");
	});
});
