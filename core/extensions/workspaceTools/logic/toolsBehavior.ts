import type { CatalogBehavior } from "@core/FileStructue/Catalog/CatalogBehavior";
import generateUniqueID from "@core/utils/generateUniqueID";
import t, { type TranslationKey } from "@ext/localization/locale/translate";
import type { ToolsType } from "../model/types";
import { typeOfGroup } from "./toolsPaths";

const GROUP_TITLE: Record<ToolsType, TranslationKey> = {
	fragment: "workspace-tools.group-fragments",
	template: "workspace-tools.group-templates",
	skill: "workspace-tools.group-skills",
};

const groupTitle = (folderName: string): string | undefined => {
	const type = typeOfGroup(folderName);
	return type && t(GROUP_TITLE[type]);
};

/** A tool is inserted elsewhere by its file name, so the name is an id that no title or edit changes. */
export const toolsBehavior: CatalogBehavior = {
	unlisted: true,
	readOnlyTopCategories: true,
	noRootArticles: true,
	lockedArticleUrl: true,
	newArticleFileName: () => generateUniqueID(),
	limitedActions: true,
	topCategoryTitle: groupTitle,
	catalogTitle: () => t("workspace-tools.catalog-title"),
};
