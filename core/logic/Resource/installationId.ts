import { STORAGE_DIR_NAME } from "@app/config/const";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import generateUniqueID from "@core/utils/generateUniqueID";

const ID_FILE = new Path(`${STORAGE_DIR_NAME}/installation-id`);
const LOCK = "gramax-installation-id";
const ids = new Map<string, Promise<string>>();

// Tabs and windows of one origin start their backends at once: the first one under the lock writes the id.
const oneAtATime = <T>(create: () => Promise<T>): Promise<T> => {
	const locks = globalThis.navigator?.locks;
	return locks ? locks.request(LOCK, create) : create();
};

const readOrCreate = async (dataPath: Path): Promise<string> => {
	const fp = new DiskFileProvider(dataPath);
	const read = async () => ((await fp.exists(ID_FILE)) ? (await fp.read(ID_FILE)).trim() : "");
	const kept = await read();
	if (kept) return kept;
	await fp.write(ID_FILE, generateUniqueID(16));
	return read();
};

/**
 * This copy of Gramax, by a random id in its data folder: two desktops with the same workspace path -- a shared
 * macOS clipboard, a remote desktop -- are told apart by it.
 */
const installationId = (dataPath: Path): Promise<string> => {
	if (!ids.has(dataPath.value)) {
		const id = oneAtATime(() => readOrCreate(dataPath));
		ids.set(dataPath.value, id);
		void id.catch(() => ids.delete(dataPath.value));
	}
	return ids.get(dataPath.value);
};

export default installationId;
