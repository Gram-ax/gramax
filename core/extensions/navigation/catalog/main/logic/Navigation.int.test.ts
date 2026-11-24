import getApplication from "@app/node/app";
import type { Category } from "@core/FileStructue/Category/Category";
import EnterpriseUser from "@ext/enterprise/EnterpriseUser";
import Permission from "@ext/security/logic/Permission/Permission";
import StrictPermissionMap from "@ext/security/logic/PermissionMap/StrictPermissionMap";
import HiddenRules from "../../../../../logic/FileStructue/Rules/HiddenRules/HiddenRule";
import LocalizationRules from "../../../../localization/core/events/LocalizationEvents";
import { ContentLanguage } from "../../../../localization/core/model/Language";
import SecurityRules from "../../../../security/logic/SecurityRules";
import getItemRef from "../../../../workspace/test/getItemRef";
import Navigation from "./Navigation";
import sortCatalogLinks from "./sortCatalogLinks";

const getNavigationData = async () => {
	const app = await getApplication();
	const errorArticlesProvider = app.customArticlePresenter;
	const nav = new Navigation();

	const user = new EnterpriseUser(
		null,
		null,
		null,
		new StrictPermissionMap({ test: new Permission(["ConfigureWorkspace"]) }),
	);
	const hr = new HiddenRules(nav, errorArticlesProvider);
	const lr = new LocalizationRules(nav, ContentLanguage.ru, errorArticlesProvider);
	const sr = new SecurityRules(user, nav, errorArticlesProvider);

	hr.mount();
	lr.mount();
	sr.mount();

	const navCatalogEntries = app.wm.current().getAllCatalogs();

	const navIndexArticleTestCatalog = await app.wm.current().getContextlessCatalog("NavigationIndexCatalog");
	const navTestCatalog = await app.wm.current().getContextlessCatalog("NavigationArticleCatalog");

	const navIndexArticleItemRef = getItemRef(navIndexArticleTestCatalog, "category/_index.md");
	const navEmptyCategoryItemRef = getItemRef(navTestCatalog, "normalArticle.md");

	return {
		nav,
		navIndexArticleTestCatalog,
		navIndexArticleItemRef,
		navTestCatalog,
		navEmptyCategoryItemRef,
		navCatalogEntries,
	};
};

describe("Navigation правильно", () => {
	test("выдаёт навигацию, если в папке один index article", async () => {
		const { nav, navIndexArticleTestCatalog, navIndexArticleItemRef } = await getNavigationData();
		const catalog = navIndexArticleTestCatalog;
		const currentItemLogicPath = navIndexArticleItemRef;

		const navItemLinks = await nav.getCatalogNav(catalog, currentItemLogicPath.path.value);

		expect(navItemLinks.length).toEqual(1);
	});

	test("добавляет ошибку index article в options категории", async () => {
		const { nav, navIndexArticleTestCatalog, navIndexArticleItemRef } = await getNavigationData();
		const category = navIndexArticleTestCatalog.findItemByItemRef<Category>(navIndexArticleItemRef);
		const error = jest
			.spyOn(category, "error", "get")
			.mockReturnValue({ type: "frontmatter", message: "frontmatter is not a mapping" });

		try {
			const navItemLinks = await nav.getCatalogNav(navIndexArticleTestCatalog, navIndexArticleItemRef.path.value);
			expect(navItemLinks[0].options).toEqual({ isHasErrorCode: true });
		} finally {
			error.mockRestore();
		}
	});

	test("фильтрует навигацию в каталоге по правилам", async () => {
		const { nav, navTestCatalog, navEmptyCategoryItemRef } = await getNavigationData();
		const catalog = navTestCatalog;
		const currentItemLogicPath = navEmptyCategoryItemRef;

		const navItemLinks = await nav.getCatalogNav(catalog, currentItemLogicPath.path.value);

		expect(navItemLinks.length).toEqual(1);
	});

	test("возвращает каталоги в правильном порядке", async () => {
		const { nav, navCatalogEntries } = await getNavigationData();

		const catalogLinks = sortCatalogLinks(await nav.getCatalogsLink(Array.from(navCatalogEntries.values())));

		expect(catalogLinks.map((cl) => cl.title)).toEqual([
			"Многоуровневый каталог",
			"data",
			"Test-catalog",
			"Test-catalog",
			"Test-catalog",
			"Test-catalog",
			"Untitled",
			"Untitled",
			"Untitled",
			"Untitled",
			"Untitled",
			"Untitled",
			"Untitled",
			"Последний каталог",
		]);
	});
});
