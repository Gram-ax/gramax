// interface FileInfo {
// 	name: string;
// 	path: Path;
// 	size: number;
// 	lastModified: Date;
// 	isDirectory: boolean;
// }

import type Path from "../Path/Path";
export interface FileInfo {
	type: "file" | "dir" | "symbolic";
	/** Not in a stat from the Rust file system. */
	mode?: number;
	size: number;
	/** Not in a stat from the Rust file system: its `signature` carries the inode. */
	ino?: number;
	path: Path;
	mtimeMs: number;
	ctimeMs: number;
	/**
	 * Size, change time and inode: differs for every write of the file, however its times were set afterwards.
	 * Absent where the file system keeps no change time of its own (FAT, exFAT, network drives) or the platform
	 * has none to tell (Windows, OPFS, a git tree).
	 */
	signature?: string;
	uid: number;
	gid: number;
	name: string;
	isFile(): boolean;
	isDirectory(): boolean;
	isSymbolicLink(): boolean;
}

export default FileInfo;
