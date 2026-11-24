import type { PageProps } from "@components/Pages/models/Pages";
import getPageLanguage from "./getPageLanguage";

type CatalogLanguages = { language: string; supportedLanguages: string[]; notFound?: boolean };

const articlePage = (content: string, catalog: CatalogLanguages) =>
	({
		page: "article",
		context: { language: { content } },
		data: { catalogProps: { notFound: false, ...catalog } },
	}) as unknown as PageProps;

const homePage = () => ({ page: "home", context: { language: { content: null } }, data: {} }) as unknown as PageProps;

const ruEnCatalog = { language: "ru", supportedLanguages: ["ru", "en"] };

describe("getPageLanguage", () => {
	test("is the language the address names", () => {
		expect(getPageLanguage(articlePage("en", ruEnCatalog))).toBe("en");
	});

	test("is the catalog's own language on a page of its main language", () => {
		expect(getPageLanguage(articlePage(null, { language: "en", supportedLanguages: ["en"] }))).toBe("en");
	});

	test("is Russian, as before, for a catalog that declares no language and for the home page", () => {
		expect(getPageLanguage(articlePage(null, { language: null, supportedLanguages: [] }))).toBe("ru");
		expect(getPageLanguage(homePage())).toBe("ru");
	});

	test("ignores a language Gramax does not know", () => {
		expect(getPageLanguage(articlePage(null, { language: '"><script>', supportedLanguages: [] }))).toBe("ru");
	});

	test("ignores a folder named like a language the catalog does not declare", () => {
		expect(getPageLanguage(articlePage("it", { language: null, supportedLanguages: [] }))).toBe("ru");
		expect(getPageLanguage(articlePage("de", ruEnCatalog))).toBe("ru");
	});

	test("is Russian, as before, on a page of a catalog that is not there", () => {
		const missing = { language: "en", supportedLanguages: ["en"], notFound: true };
		expect(getPageLanguage(articlePage(null, missing))).toBe("ru");
	});
});
