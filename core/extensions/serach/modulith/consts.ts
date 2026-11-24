import { STORAGE_DIR_NAME } from "@app/config/const";
import Path from "@core/FileProvider/Path/Path";

/** The search folder of a static site or a cloud catalog, which released code reads. */
export const MODULITH_BASE = new Path(`${STORAGE_DIR_NAME}/.modulith`);
/** The search folder in the app's own data; `.storage/<catalog>` holds comment caches, so not `search`. */
export const SEARCH_DATA_BASE = new Path(`${STORAGE_DIR_NAME}/.search`);
export const CACHE_DIR = new Path(".cache");

export const TENANT_NAME = "local7";
