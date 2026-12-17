import { STORAGE_DIR_NAME } from "@app/config/const";
import Path from "@core/FileProvider/Path/Path";

/** The search folder of a static site or a cloud catalog, which released code reads. */
export const MODULITH_BASE = new Path(`${STORAGE_DIR_NAME}/.modulith`);
/** The search folder in the app's own data; `.storage/<catalog>` holds comment caches, so not `search`. */
export const SEARCH_DATA_BASE = new Path(`${STORAGE_DIR_NAME}/.search`);
/** Where the app's index keeps what is not in the database; apart from the parse cache, which outlives a new index. */
export const SEARCH_INDEX_BASE = SEARCH_DATA_BASE.join(new Path("index"));
export const CACHE_DIR = new Path(".cache");

export const TENANT_NAME = "local7";
