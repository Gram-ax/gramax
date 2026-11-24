import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import filesUnder from "@core/FileProvider/utils/filesUnder";

const TRASH = new Path(".workspace/trash");
// Undo does not outlive the editor, but another window of the workspace may still undo what it put here.
const KEEP_MS = 24 * 60 * 60 * 1000;
const ENTRY = /^\d+-\d+-[a-z0-9]+$/;

/**
 * An entry `<put time>-<n>-<random>` holds one file at its workspace path; the random part keeps apart the entries
 * that two windows put in the same millisecond.
 */
export default class ResourceTrash {
	private static _count = 0;

	constructor(private readonly _fp: FileProvider) {}

	/** Whoever still names the file: the entry it went to, to take it back from; `null` -- no file there. */
	async putAway(path: Path): Promise<string | null> {
		await this.sweep();
		if (!(await isFile(this._fp, path))) return null;
		const random = Math.random().toString(36).slice(2, 10);
		const name = `${Date.now()}-${++ResourceTrash._count}-${random}`;
		await this._fp.move(path, TRASH.join(new Path(name)).join(path));
		return name;
	}

	async take(path: Path, to: Path): Promise<boolean> {
		const entry = await this._find(path);
		return !!entry && this.takeOut(entry.nameWithExtension, path, to);
	}

	async takeOut(entryName: string, path: Path, to = path): Promise<boolean> {
		if (!ENTRY.test(entryName)) return false;
		const entry = TRASH.join(new Path(entryName));
		if (!(await isFile(this._fp, entry.join(path))) || (await this._fp.exists(to))) return false;
		await this._fp.move(entry.join(path), to);
		await this._deleteEmptyDirs(entry, entry.join(path).parentDirectoryPath);
		return true;
	}

	async locate(path: Path): Promise<Path | null> {
		return (await this._find(path))?.join(path) ?? null;
	}

	async namesIn(dir: Path): Promise<string[]> {
		const names: string[] = [];
		for (const entry of await this._entries()) {
			const items = await this._fp.getItems(entry.join(dir));
			for (const item of items) if (item.type === "file") names.push(item.name);
		}
		return names;
	}

	async sweep(now = Date.now()): Promise<void> {
		for (const entry of await this._entries()) {
			if (now - putTime(entry) <= KEEP_MS) continue;
			await this._bringBackShown(entry);
			await this._fp.delete(entry, true);
		}
	}

	// The edit that took a file out is saved after it, and may never be: a file an article of its folder still names
	// goes back to its path.
	private async _bringBackShown(entry: Path): Promise<void> {
		for (const { path: file } of await filesUnder(this._fp, entry)) {
			const path = entry.subDirectory(file);
			if ((await this._fp.exists(path)) || !(await this._isNamedNextTo(path))) continue;
			await this._fp.move(file, path);
		}
	}

	private async _isNamedNextTo(path: Path): Promise<boolean> {
		for (const item of await this._fp.getItems(path.parentDirectoryPath)) {
			if (item.type !== "file" || item.path.extension !== "md") continue;
			if (namesFile(await this._fp.read(item.path), path.nameWithExtension)) return true;
		}
		return false;
	}

	private async _find(path: Path): Promise<Path | null> {
		const entries = await this._entries();
		for (const entry of entries.reverse()) {
			if (await isFile(this._fp, entry.join(path))) return entry;
		}
		return null;
	}

	private async _deleteEmptyDirs(entry: Path, from: Path): Promise<void> {
		for (let dir = from; entry.subDirectory(dir) !== null; dir = dir.parentDirectoryPath) {
			if ((await this._fp.getItems(dir)).length) return;
			await this._fp.delete(dir);
			if (dir.compare(entry)) return;
		}
	}

	private async _entries(): Promise<Path[]> {
		const items = await this._fp.getItems(TRASH);
		return items
			.filter((item) => item.type === "dir")
			.map((item) => TRASH.join(new Path(item.name)))
			.sort((a, b) => putTime(a) - putTime(b) || putCount(a) - putCount(b));
	}
}

/** The trash holds files only: a folder would take every file in it along. */
export const isFile = async (fp: FileProvider, path: Path): Promise<boolean> =>
	(await fp.exists(path)) && !!(await fp.getStat(path))?.isFile();

const PART_OF_A_NAME = /[\p{L}\p{N}_.-]/u;

/** `name` stands in `text` as a whole file name: `data.mp4` does not name `a.mp4`. */
const namesFile = (text: string, name: string): boolean => {
	for (let at = text.indexOf(name); at !== -1; at = text.indexOf(name, at + 1)) {
		const around = [text[at - 1], text[at + name.length]];
		if (!around.some((char) => char && PART_OF_A_NAME.test(char))) return true;
	}
	return false;
};

const putTime = (entry: Path): number => Number.parseInt(entry.nameWithExtension, 10) || 0;
const putCount = (entry: Path): number => Number.parseInt(entry.nameWithExtension.split("-")[1], 10) || 0;
