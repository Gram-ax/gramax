import { DOC_ROOT_FILENAMES } from "@app/config/const";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { ICONS_FOLDER } from "@ext/markdown/elements/icon/logic/IconProvider";

const LOGO_FILE = /^logo(_dark)?\.[^/]+$/;

/** Where a catalog's settings files lie and which of its `logo.*` files are logos: an article named `logo` stores its images so too. */
export type CatalogSettingsFiles = { docRootPath: string; logos: string[] };

export const getCatalogSettingsFiles = (catalog: ReadonlyCatalog): CatalogSettingsFiles => ({
	docRootPath: catalog.getRepositoryRelativePath(catalog.getRootCategoryRef()).value,
	logos: [catalog.props.logo, catalog.props.logo_dark].filter(Boolean),
});

/**
 * Whether a repository path is one of the files the catalog settings window writes: the doc-root,
 * `.gitattributes`, the logos and the icon library, all next to the doc-root.
 * @param anyLogo take any `logo.*` for a logo: a deleted one the props no longer name, or one in a commit whose props are not read.
 */
export const isCatalogSettingsFile = (
	repoPath: string,
	{ docRootPath, logos }: CatalogSettingsFiles,
	anyLogo = false,
): boolean => {
	const prefix = docRootPath.slice(0, docRootPath.lastIndexOf("/") + 1);
	if (!repoPath.startsWith(prefix)) return false;

	const path = repoPath.slice(prefix.length);
	if (path.startsWith(`${ICONS_FOLDER}/`)) return true;
	if (path.includes("/")) return false;

	return (
		(DOC_ROOT_FILENAMES as readonly string[]).includes(path) ||
		path === ".gitattributes" ||
		(LOGO_FILE.test(path) && (anyLogo || logos.includes(path)))
	);
};
