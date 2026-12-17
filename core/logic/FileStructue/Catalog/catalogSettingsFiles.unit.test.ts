import { isCatalogSettingsFile } from "./catalogSettingsFiles";

const logos = ["logo.svg", "logo_dark.png"];

describe("isCatalogSettingsFile", () => {
	test.each([
		[".doc-root.yaml", ".doc-root.yaml"],
		["doc-root.yml", "doc-root.yml"],
		[".gitattributes", ".doc-root.yaml"],
		["logo.svg", ".doc-root.yaml"],
		["logo_dark.png", ".doc-root.yaml"],
		[".icons/star.svg", ".doc-root.yaml"],
		["docs/.doc-root.yaml", "docs/.doc-root.yaml"],
		["docs/.gitattributes", "docs/.doc-root.yaml"],
		["docs/.icons/star.svg", "docs/.doc-root.yaml"],
	])("%s is a settings file of the catalog whose doc-root is «%s»", (path, docRootPath) => {
		expect(isCatalogSettingsFile(path, { docRootPath, logos })).toBe(true);
	});

	test.each([
		["intro.md", ".doc-root.yaml"],
		["imgs/logo.svg", ".doc-root.yaml"],
		["category/.doc-root.yaml", ".doc-root.yaml"],
		[".doc-root.yaml", "docs/.doc-root.yaml"],
		["docs/intro.md", "docs/.doc-root.yaml"],
		["docs-old/.doc-root.yaml", "docs/.doc-root.yaml"],
		[".gramax/mr/open.yaml", ".doc-root.yaml"],
	])("%s is not a settings file of the catalog whose doc-root is «%s»", (path, docRootPath) => {
		expect(isCatalogSettingsFile(path, { docRootPath, logos })).toBe(false);
	});

	test("takes a logo-named file for a logo only when the props name it or the change deletes it", () => {
		const settingsFiles = { docRootPath: ".doc-root.yaml", logos };

		expect(isCatalogSettingsFile("logo.png", settingsFiles)).toBe(false);
		expect(isCatalogSettingsFile("logo.png", settingsFiles, true)).toBe(true);
	});
});
