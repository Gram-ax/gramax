import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { TranslationKey } from "@ext/localization/locale/translate";
import type { CategoryLink, ItemLink } from "@ext/navigation/NavigationLinks";
import type { ExportFileFormat, ExportLevel, SharePopoverPreferences } from "./sharePopoverPreferences";

export const exportFileContentKeys = (format: ExportFileFormat, level: ExportLevel): TranslationKey[] =>
	format === "zip"
		? ["catalog.share.export-file-content.zip"]
		: [`catalog.share.export-file-content.${level}`, "catalog.share.export-file-content.embeds"];

export type ExportTarget = {
	fileName: string;
	isCategory: boolean;
	itemRefPath?: string;
	title: string;
};

type CurrentExportItem = {
	/** The open item: an article, or a category opened as a page of its own. */
	article: ItemLink | null;
	/** The open item once it has child articles: the section exported with them. */
	category: CategoryLink | null;
};

type ExportTemplate = string | { title?: string };

export const getTemplateNames = (templates: ExportTemplate[] | undefined): string[] => [
	...new Set(
		(templates ?? [])
			.map((template) => (typeof template === "string" ? template : template.title))
			.filter((template): template is string => Boolean(template)),
	),
];

export const getExportItemFromLinks = (links: ItemLink[], path?: string): CurrentExportItem => {
	if (!path) return { article: null, category: null };
	const find = (items: ItemLink[]): CurrentExportItem | null => {
		for (const item of items) {
			const children = item.type === ItemType.category ? ((item as CategoryLink).items ?? []) : [];
			if (item.ref.path === path)
				return { article: item, category: children.length ? (item as CategoryLink) : null };
			const match = find(children);
			if (match) return match;
		}
		return null;
	};
	return find(links) ?? { article: null, category: null };
};

export const exportTargetFor = ({
	article,
	catalog,
	category,
	level,
}: {
	article: { fileName: string; ref: { path: string }; title: string } | null;
	catalog: { name: string; title: string };
	category: CategoryLink | null;
	level: ExportLevel;
}): ExportTarget => {
	if (level === "article" && article)
		return { fileName: article.fileName, isCategory: false, itemRefPath: article.ref.path, title: article.title };
	if (level === "category" && category)
		return { fileName: category.fileName, isCategory: true, itemRefPath: category.ref.path, title: category.title };
	return { fileName: catalog.name, isCategory: false, title: catalog.title };
};

/** A saved choice the open page cannot take stays saved: it comes back on a page that can. */
export const exportChoiceFor = ({
	canUseZip,
	levels,
	preferences,
}: {
	canUseZip: boolean;
	levels: ExportLevel[];
	preferences: Pick<SharePopoverPreferences, "exportFormat" | "exportLevel">;
}) => {
	const level = levels.includes(preferences.exportLevel) ? preferences.exportLevel : (levels.at(-1) ?? "catalog");
	const canExportZip = canUseZip && level === "catalog";
	const format: ExportFileFormat =
		preferences.exportFormat === "zip" && !canExportZip ? "pdf" : preferences.exportFormat;
	return { level, format, canExportZip };
};
