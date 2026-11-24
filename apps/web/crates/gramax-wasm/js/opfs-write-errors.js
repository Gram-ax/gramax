// emscripten's own function plus ENOSPC (apps/web/postbuild.ts fails the build once the original changes). Chromium
// reports a full disk as FILE_ERROR_NO_SPACE (-8) in place of the written count: 4294967288, -EBADF to wasmfs.
addToLibrary({
	_wasmfs_opfs_write_access__deps: ["$wasmfsOPFSAccessHandles"],
	_wasmfs_opfs_write_access: (accessID, bufPtr, len, pos) => {
		// emscripten's errno numbering; plain numbers keep the file valid JS for tsc and the unit test.
		const EINVAL = 28;
		const EIO = 29;
		const ENOSPC = 51;
		const FILE_ERROR_NO_SPACE = -8;

		const accessHandle = wasmfsOPFSAccessHandles.get(accessID);
		const data = HEAPU8.subarray(bufPtr, bufPtr + len);
		let written;
		try {
			written = accessHandle.write(data, { at: pos });
		} catch (e) {
			if (e.name === "QuotaExceededError") return -ENOSPC;
			if (e.name === "TypeError") return -EINVAL;
			return -EIO;
		}
		if (written <= len) return written;
		return (written | 0) === FILE_ERROR_NO_SPACE ? -ENOSPC : -EIO;
	},
});
