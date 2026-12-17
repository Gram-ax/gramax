import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { TENANT_NAME } from "@ext/serach/modulith/consts";

// The index of the versions that kept it in memory. The parse cache next to it stays: the new index takes the parsed
// attachments from it instead of parsing them again.
const LEGACY_ENTRIES = [
	new Path("index.kv"),
	new Path("info.json"),
	new Path("built-catalogs.json"),
	new Path(TENANT_NAME),
];

/** The new index is built the usual way; until then the search finds what it has already indexed. */
export const removeLegacyIndex = async (searchFolder: FileProvider): Promise<void> => {
	if (!(await searchFolder.exists(LEGACY_ENTRIES[0]))) return;
	for (const entry of LEGACY_ENTRIES) await searchFolder.delete(entry);
};
