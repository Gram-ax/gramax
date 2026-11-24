import { getExecutingEnvironment } from "@app/resolveModule/env";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";

// A built site has no git at runtime: report the same broken repository a build without `--versions` reports,
// or the merge-request panel asks a server that is not there for the current branch on every page.
const getBuildRepositoryError = (catalog: ReadonlyCatalog): Error => {
	if (catalog.repo instanceof BrokenRepository) return catalog.repo.error;
	return getExecutingEnvironment() === "cli" ? new Error("A built site has no repository") : null;
};

export default getBuildRepositoryError;
