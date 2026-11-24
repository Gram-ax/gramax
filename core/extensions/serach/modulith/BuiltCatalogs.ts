import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";

const FILE = new Path("built-catalogs.json");

export type BuiltCatalogsStorage = Pick<FileProvider, "exists" | "read" | "write">;

/**
 * Catalogs whose index was built to the end. Kept in the index folder, so a format change that wipes the folder
 * wipes the marks too; a mark reaches the file only with the commit that saved the catalog's articles.
 */
export class BuiltCatalogs {
	private _saved: Promise<Set<string>> | undefined;
	private readonly _unsaved = new Set<string>();
	private _generation = 0;
	private _savedGeneration = 0;

	constructor(private readonly _storage: BuiltCatalogsStorage) {}

	async has(wsPath: WorkspacePath, catalogName: string): Promise<boolean> {
		const id = key(wsPath, catalogName);
		return this._unsaved.has(id) || (await this._load()).has(id);
	}

	mark(wsPath: WorkspacePath, catalogName: string): void {
		this._unsaved.add(key(wsPath, catalogName));
		this._generation++;
	}

	async unmark(wsPath: WorkspacePath, catalogName: string): Promise<void> {
		const id = key(wsPath, catalogName);
		this._unsaved.delete(id);
		(await this._load()).delete(id);
		this._generation++;
	}

	/**
	 * Takes the marks before the index commit starts and returns what saves them once it succeeded: a catalog that
	 * finishes while the commit runs is not in it, so its mark waits for the next one.
	 */
	prepareSave(): () => Promise<void> {
		const ids = [...this._unsaved];
		const generation = this._generation;
		return async () => {
			if (generation === this._savedGeneration) return;
			const saved = await this._load();
			for (const id of ids) if (this._unsaved.delete(id)) saved.add(id);
			await this._storage.write(FILE, JSON.stringify([...saved]));
			this._savedGeneration = generation;
		};
	}

	private _load(): Promise<Set<string>> {
		this._saved ??= this._read();
		return this._saved;
	}

	private async _read(): Promise<Set<string>> {
		try {
			if (!(await this._storage.exists(FILE))) return new Set();
			const ids: unknown = JSON.parse(await this._storage.read(FILE));
			return new Set(Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : []);
		} catch {
			return new Set();
		}
	}
}

const key = (wsPath: WorkspacePath, catalogName: string) => `${wsPath}\n${catalogName}`;

/** For an index that is published as is, like a static site's: marks there would only ship with it. */
export const unsavedBuiltCatalogs: BuiltCatalogsStorage = {
	exists: async () => false,
	read: async () => "",
	write: async () => {},
};
