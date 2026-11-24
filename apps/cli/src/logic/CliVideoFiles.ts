import type MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import type Path from "@core/FileProvider/Path/Path";
import { diskPathOf } from "@core/FileProvider/ResourceReadSource";
import { readLfsPointer } from "@core/GitLfs/logic/isLikelyLfsPointer";
import { copyFile, mkdir, writeFile } from "fs/promises";
import { dirname } from "path";
import type CliLfsPointerPuller from "./CliLfsPointerPuller";
import type { StaticVideoFiles } from "./StaticContentCopier";

/** Copies a catalog's videos into the build file to file: a video runs to hundreds of megabytes. */
export default class CliVideoFiles implements StaticVideoFiles {
	constructor(
		private _wfp: MountFileProvider,
		private _lfs: CliLfsPointerPuller,
	) {}

	async copy(from: Path, to: Path): Promise<boolean> {
		await mkdir(dirname(to.value), { recursive: true });
		const file = diskPathOf(this._wfp, from);
		if (file) {
			const pointer = await readLfsPointer(this._wfp, from);
			if (pointer) await this._lfs.checkout(from, pointer);
			await copyFile(file, to.value);
			return true;
		}

		const object = await this._lfs.objectFile(from);
		// A version keeps a video committed without LFS in git itself, and git reads a blob whole anyway.
		if (object) await copyFile(object, to.value);
		else await writeFile(to.value, await this._wfp.readAsBinary(from));
		return true;
	}
}
