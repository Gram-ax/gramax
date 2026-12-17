import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { ArticleLink, CategoryLink } from "@ext/navigation/NavigationLinks";
import {
	exportChoiceFor,
	exportFileContentKeys,
	exportTargetFor,
	getExportItemFromLinks,
	getTemplateNames,
} from "./exportChoice";

const category: CategoryLink = {
	type: ItemType.category,
	fileName: "section",
	icon: "folder",
	isCurrentLink: false,
	isExpanded: true,
	items: [],
	pathname: "/section",
	ref: { path: "section/_index.md", storageId: "test" },
	title: "Section",
};

const article: ArticleLink = {
	type: ItemType.article,
	fileName: "article",
	icon: "file",
	isCurrentLink: true,
	pathname: "/section/article",
	ref: { path: "section/article/_index.md", storageId: "test" },
	title: "Article",
};

describe("getExportItemFromLinks", () => {
	it("gives an article without children no section, even inside one", () => {
		const parent: CategoryLink = { ...category, items: [article] };
		expect(getExportItemFromLinks([parent], article.ref.path)).toEqual({ article, category: null });
	});

	it("treats a section with child articles as both an article and a section", () => {
		const section: CategoryLink = { ...category, items: [article] };
		expect(getExportItemFromLinks([section], section.ref.path)).toEqual({ article: section, category: section });
	});

	it("gives a section with no child articles no section level", () => {
		expect(getExportItemFromLinks([category], category.ref.path)).toEqual({ article: category, category: null });
	});

	it("finds a nested section with its children", () => {
		const nested: CategoryLink = {
			...category,
			items: [article],
			ref: { path: "section/nested/_index.md", storageId: "test" },
		};
		const parent: CategoryLink = { ...category, items: [nested] };
		expect(getExportItemFromLinks([parent], nested.ref.path)).toEqual({ article: nested, category: nested });
	});

	it("does not return an unrelated article for an unknown path", () => {
		expect(getExportItemFromLinks([article], "missing.md")).toEqual({ article: null, category: null });
	});
});

describe("exportTargetFor", () => {
	const catalog = { name: "catalog", title: "Catalog" };

	it("uses a category target for recursive section export", () => {
		expect(exportTargetFor({ article, catalog, category, level: "category" })).toEqual({
			fileName: category.fileName,
			isCategory: true,
			itemRefPath: category.ref.path,
			title: category.title,
		});
	});

	it("uses an article target for one-article export", () => {
		expect(exportTargetFor({ article, catalog, category, level: "article" })).toEqual({
			fileName: article.fileName,
			isCategory: false,
			itemRefPath: article.ref.path,
			title: article.title,
		});
	});
});

describe("getTemplateNames", () => {
	it("uses template titles from both page data and workspace template objects", () => {
		expect(getTemplateNames(["default.css", { title: "print.css" }, { title: "print.css" }, {}])).toEqual([
			"default.css",
			"print.css",
		]);
	});
});

describe("exportFileContentKeys", () => {
	it("describes a document export by its level", () => {
		expect(exportFileContentKeys("pdf", "catalog")).toEqual([
			"catalog.share.export-file-content.catalog",
			"catalog.share.export-file-content.embeds",
		]);
		expect(exportFileContentKeys("docx", "category")).toEqual([
			"catalog.share.export-file-content.category",
			"catalog.share.export-file-content.embeds",
		]);
	});

	it("describes the archive as catalog source files", () => {
		expect(exportFileContentKeys("zip", "catalog")).toEqual(["catalog.share.export-file-content.zip"]);
	});
});

describe("exportChoiceFor", () => {
	it("keeps a saved level the open page offers", () => {
		const choice = exportChoiceFor({
			canUseZip: true,
			levels: ["catalog", "article"],
			preferences: { exportFormat: "docx", exportLevel: "article" },
		});
		expect(choice).toEqual({ level: "article", format: "docx", canExportZip: false });
	});

	it("takes the narrowest level when the saved one is not on the open page", () => {
		const choice = exportChoiceFor({
			canUseZip: true,
			levels: ["catalog", "article"],
			preferences: { exportFormat: "pdf", exportLevel: "category" },
		});
		expect(choice.level).toBe("article");
	});

	it("shows PDF for a saved ZIP below the catalog level or where ZIP is not offered", () => {
		const preferences = { exportFormat: "zip", exportLevel: "article" } as const;
		expect(exportChoiceFor({ canUseZip: true, levels: ["catalog", "article"], preferences }).format).toBe("pdf");
		expect(
			exportChoiceFor({
				canUseZip: false,
				levels: ["catalog"],
				preferences: { ...preferences, exportLevel: "catalog" },
			}).format,
		).toBe("pdf");
		expect(
			exportChoiceFor({
				canUseZip: true,
				levels: ["catalog"],
				preferences: { ...preferences, exportLevel: "catalog" },
			}),
		).toEqual({ level: "catalog", format: "zip", canExportZip: true });
	});
});
