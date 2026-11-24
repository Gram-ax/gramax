import BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import catalogSubject from "@core/Operations/catalogSubject";

/** What the clone and the recovery of a catalog are found by; `useRemoteProgress` names them the same way. */
const cloneSubject = (workspacePath: string, catalogName: string): string =>
	catalogSubject(workspacePath, BaseCatalog.parseName(catalogName).name);

export default cloneSubject;
