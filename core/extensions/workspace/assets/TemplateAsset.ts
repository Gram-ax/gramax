import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { Asset } from "./Asset";

export interface TemplateFile {
	name: string;
	buffer: Buffer;
}

// A repeated query parameter reaches the command as an array, and `Path` joins an array as a path.
const isFileName = (name: unknown): name is string =>
	typeof name === "string" && !!name && name !== "." && name !== ".." && !/[/\\]/.test(name);

export class TemplateAsset extends Asset {
	private readonly _path: Path;
	private readonly _validExtensions: string[];

	constructor(folderPath: string, fp: FileProvider, validExtensions: string[]) {
		super(fp);
		this._path = new Path(folderPath);
		this._validExtensions = validExtensions;
	}

	async list(): Promise<string[]> {
		const files = await this._listDir(this._path);
		return files.filter((f) => this._isValid(f));
	}

	async getContent(name: string): Promise<Buffer | null> {
		if (!isFileName(name)) return null;
		return this._readBinary(this._templatePath(name));
	}

	async getContentAsString(name: string): Promise<string | null> {
		if (!isFileName(name)) return null;
		return this._read(this._templatePath(name));
	}

	async add(templates: TemplateFile[]): Promise<void> {
		for (const t of templates) {
			await this._write(this._templatePath(t.name), t.buffer);
		}
	}

	async delete(names: string[]): Promise<void> {
		await names.mapAsync((n) => this._remove(this._templatePath(n)));
	}

	private _templatePath(name: string): Path {
		if (!isFileName(name)) throw new Error(`Template name '${name}' is not a file name`);
		return this._path.join(new Path(name));
	}

	private _isValid(fileName: string): boolean {
		const dot = fileName.lastIndexOf(".");
		if (dot === -1 || dot === fileName.length - 1) return false;
		const ext = fileName.substring(dot + 1).toLowerCase();
		return this._validExtensions.some((v) => ext.startsWith(v));
	}
}
