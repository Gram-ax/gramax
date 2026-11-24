import { getExecutingEnvironment } from "@app/resolveModule/env";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";

const hasBranchToReport = (catalog: ReadonlyCatalog): boolean =>
	getExecutingEnvironment() === "cli"
		? Boolean(catalog.props.resolvedVersions?.length)
		: Boolean(catalog.repo.storage);

// The branch the page is built from. `undefined`: nothing to report, and JSON.stringify drops the key — a catalog
// without git, or a CLI build without versions. `null`: git was asked and named no branch (a detached CI checkout),
// so SwitchVersion uses its own label.
const getPageBranchName = async (catalog: ReadonlyCatalog): Promise<string | null | undefined> => {
	if (!hasBranchToReport(catalog)) return undefined;
	try {
		return await catalog.repo.gvc.getCurrentBranchName();
	} catch {
		return null;
	}
};

export default getPageBranchName;
