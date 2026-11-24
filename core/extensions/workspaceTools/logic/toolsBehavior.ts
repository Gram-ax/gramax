import type { CatalogBehavior } from "@core/FileStructue/Catalog/CatalogBehavior";
import generateUniqueID from "@core/utils/generateUniqueID";
import { tw } from "../locale/tw";
import { GROUP_FOLDER } from "../model/constants";

const groupTitle = (folderName: string): string | undefined => {
	if (folderName === GROUP_FOLDER.fragment) return tw("group-fragments");
	if (folderName === GROUP_FOLDER.template) return tw("group-templates");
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
	catalogTitle: () => tw("catalog-title"),
};
