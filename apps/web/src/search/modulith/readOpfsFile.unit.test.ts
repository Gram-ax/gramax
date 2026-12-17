/**
 * @jest-environment node
 */
import { readOpfsFile } from "./readOpfsFile";

type Folder = { [name: string]: Folder | Uint8Array };

const domError = (name: string) => new DOMException(name, name);

const handleOf = (folder: Folder, lockedTimes = 0) => {
	let locks = lockedTimes;
	return {
		getDirectoryHandle: async (name: string) => {
			const entry = folder[name];
			if (!entry) throw domError("NotFoundError");
			if (entry instanceof Uint8Array) throw domError("TypeMismatchError");
			return handleOf(entry, lockedTimes);
		},
		getFileHandle: async (name: string) => {
			const entry = folder[name];
			if (!entry) throw domError("NotFoundError");
			if (!(entry instanceof Uint8Array)) throw domError("TypeMismatchError");
			return {
				getFile: async () => {
					if (locks-- > 0) throw domError("NoModificationAllowedError");
					return new Blob([entry as BlobPart]);
				},
			};
		},
	};
};

const withOpfs = (root: Folder, lockedTimes = 0) => {
	Object.defineProperty(globalThis, "navigator", {
		configurable: true,
		value: { storage: { getDirectory: async () => handleOf(root, lockedTimes) } },
	});
};

describe("Reading a file of the wasm file system from OPFS", () => {
	const root = { docs: { catalog: { "report.pdf": new Uint8Array([1, 2, 3]) } } };

	test("finds a path under the mount in the same folders of OPFS", async () => {
		withOpfs(root);

		expect([...((await readOpfsFile("/mnt/docs/catalog/report.pdf")) ?? [])]).toEqual([1, 2, 3]);
	});

	test("gives nothing for a missing file or a path outside the mount", async () => {
		withOpfs(root);

		expect(await readOpfsFile("/mnt/docs/catalog/missing.pdf")).toBeUndefined();
		expect(await readOpfsFile("/mnt/docs/missing/report.pdf")).toBeUndefined();
		expect(await readOpfsFile("/docs/catalog/report.pdf")).toBeUndefined();
	});

	test("waits while the wasm file system holds the file", async () => {
		withOpfs(root, 2);

		expect([...((await readOpfsFile("/mnt/docs/catalog/report.pdf")) ?? [])]).toEqual([1, 2, 3]);
	});
});
