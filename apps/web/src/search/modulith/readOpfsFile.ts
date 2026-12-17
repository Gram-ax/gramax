import { Buffer } from "buffer";

// The wasm file system mounts the origin's OPFS here (`MOUNTPOINT` in gramax-wasm), so a path under it names an OPFS file.
const OPFS_MOUNT = "/mnt/";

// OPFS refuses `getFile` while the wasm file system holds the file's exclusive access handle, as when it writes it.
const LOCKED_ERRORS = ["NoModificationAllowedError", "InvalidStateError"];
const LOCKED_RETRIES = 10;
const LOCKED_RETRY_MS = 200;

/**
 * A file the wasm file system keeps in OPFS, read straight from OPFS: it goes neither through the wasm memory, which
 * never gives back what it once held, nor through the page. `undefined` where there is no such file.
 */
export async function readOpfsFile(path: string): Promise<Buffer | undefined> {
	if (!path.startsWith(OPFS_MOUNT)) return undefined;
	const names = path.slice(OPFS_MOUNT.length).split("/").filter(Boolean);
	let folder = await navigator.storage.getDirectory();
	try {
		for (const name of names.slice(0, -1)) folder = await folder.getDirectoryHandle(name);
		const handle = await folder.getFileHandle(names.at(-1));
		return Buffer.from(await (await getFileWhenUnlocked(handle)).arrayBuffer());
	} catch (error) {
		if (error instanceof DOMException && (error.name === "NotFoundError" || error.name === "TypeMismatchError"))
			return undefined;
		throw error;
	}
}

async function getFileWhenUnlocked(handle: FileSystemFileHandle): Promise<File> {
	for (let attempt = 0; ; attempt++) {
		try {
			return await handle.getFile();
		} catch (error) {
			const locked = error instanceof DOMException && LOCKED_ERRORS.includes(error.name);
			if (!locked || attempt >= LOCKED_RETRIES) throw error;
			await new Promise((resolve) => setTimeout(resolve, LOCKED_RETRY_MS));
		}
	}
}
