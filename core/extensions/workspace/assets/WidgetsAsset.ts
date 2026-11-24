import Path from "@core/FileProvider/Path/Path";
import { uniqueName } from "@core/utils/uniqueName";
import {
	isWidgetHash,
	isWidgetId,
	isWidgetResourceName,
	toWidgetResourceName,
} from "@ext/workspace/layout/widgetFiles";
import type { WidgetDocument } from "../layout/widgetDocuments";
import { Asset } from "./Asset";

const FOLDER = new Path("widgets");
const MARKDOWN = ".md";
const CLOUD_RESOURCES = new Path("widget-cache");

/** Home page text blocks: `widgets/<id>.md` and the files it refers to in `widgets/<id>/`. */
export class WidgetsAsset extends Asset {
	async getCloudContent(id: string): Promise<{ hash: string; html?: string; resourceNames: string[] } | null> {
		const text = await this._read(FOLDER.join(new Path(`${this._checkedId(id)}.cloud.json`)));
		if (!text) return null;
		try {
			const value = JSON.parse(text);
			return value &&
				isWidgetHash(value.hash) &&
				(value.html === undefined || typeof value.html === "string") &&
				Array.isArray(value.resourceNames) &&
				value.resourceNames.every(isWidgetResourceName)
				? value
				: null;
		} catch {
			return null;
		}
	}

	async setCloudContent(id: string, value: { hash: string; html?: string; resourceNames: string[] }): Promise<void> {
		const before = await this.getCloudContent(id);
		if (before?.hash !== value.hash) {
			const cache = CLOUD_RESOURCES.join(new Path(this._checkedId(id)));
			if (await this._exists(cache)) await this._remove(cache);
		}
		await this._write(FOLDER.join(new Path(`${this._checkedId(id)}.cloud.json`)), JSON.stringify(value));
	}

	/**
	 * Writes the shared text blocks GES sent and drops the blocks it no longer has. Other files of a block stay:
	 * one may have been added by an edit not saved yet, and saving the home page prunes the rest.
	 */
	async sync(documents: WidgetDocument[], previousIds: string[], keptIds: string[]): Promise<void> {
		// Check the whole batch before writing: different spellings can name the same file on another client.
		for (const { id, resources } of documents) {
			this._checkedId(id);
			const incoming = new Set<string>();
			for (const name of Object.keys(resources)) {
				if (!isWidgetResourceName(name) || incoming.has(name.toLowerCase()))
					throw new Error(`Widget file name '${name}' is not portable or unique`);
				incoming.add(name.toLowerCase());
			}
		}
		for (const { id, markdown, resources } of documents) {
			const incoming = new Set(Object.keys(resources).map((name) => name.toLowerCase()));
			// GES supplies the saved attachments. Remove stale spellings before writing on Windows too.
			const aliases = (await this.resourceNames(id)).filter(
				(name) => incoming.has(name.toLowerCase()) && !Object.hasOwn(resources, name),
			);
			await this.deleteResources(id, aliases);
			for (const [name, data] of Object.entries(resources))
				await this.setResource(id, name, Buffer.from(data, "base64"));
			await this.setMarkdown(id, markdown);
		}
		const kept = new Set(keptIds);
		for (const id of previousIds) if (!kept.has(id)) await this.delete(id);
	}

	async ids(): Promise<string[]> {
		const entries = await this._listDir(FOLDER);
		const ids = entries.map((entry) =>
			entry.endsWith(".cloud.json")
				? entry.slice(0, -".cloud.json".length)
				: entry.endsWith(MARKDOWN)
					? entry.slice(0, -MARKDOWN.length)
					: entry,
		);
		return Array.from(new Set(ids.filter(isWidgetId)));
	}

	async getMarkdown(id: string): Promise<string | null> {
		const path = this._markdownPath(id);
		return (await this._exists(path)) ? this._fp.read(path) : null;
	}

	setMarkdown(id: string, markdown: string): Promise<void> {
		return this._write(this._markdownPath(id), markdown);
	}

	resourceNames(id: string): Promise<string[]> {
		return this._listDir(this._folderPath(id)).then((names) => names.filter(isWidgetResourceName));
	}

	async getResource(id: string, name: string): Promise<Buffer | null> {
		const local = await this.getLocalResource(id, name);
		if (local !== null) return local;
		const cached = await this.getCloudContent(id);
		if (!cached) return null;
		return this.getCloudResource(id, cached.hash, name);
	}

	/** A file stored on this device, never a copy downloaded from GES Cloud. */
	async getLocalResource(id: string, name: string): Promise<Buffer | null> {
		return this._readBinary(this._resourcePath(id, name));
	}

	async getCloudResource(id: string, hash: string, name: string): Promise<Buffer | null> {
		return this._readBinary(this._cloudResourcePath(id, hash, name));
	}

	setCloudResource(id: string, hash: string, name: string, bytes: Buffer): Promise<void> {
		return this._write(this._cloudResourcePath(id, hash, name), bytes);
	}

	private _cloudResourcePath(id: string, hash: string, name: string): Path {
		if (!isWidgetHash(hash) || !isWidgetResourceName(name))
			throw new Error("Invalid widget resource version or name");
		return CLOUD_RESOURCES.join(new Path(this._checkedId(id)))
			.join(new Path(hash))
			.join(new Path(name));
	}

	setResource(id: string, name: string, data: Buffer): Promise<void> {
		return this._write(this._resourcePath(id, name), data);
	}

	/** Stores a new file under a free name, or finds the same bytes already stored; answers with the name. */
	async addResource(id: string, wanted: string, data: Buffer): Promise<string> {
		const base = toWidgetResourceName(wanted);
		const dot = base.lastIndexOf(".");
		const [stem, extension] = dot > 0 ? [base.slice(0, dot), base.slice(dot)] : [base, ""];
		const taken = Array.from(
			new Set([...(await this.resourceNames(id)), ...((await this.getCloudContent(id))?.resourceNames ?? [])]),
		);
		const conflicts: string[] = [];
		for (;;) {
			const name = uniqueName(stem, conflicts, extension, undefined, true);
			const existing = taken.filter((stored) => stored.toLowerCase() === name.toLowerCase());
			if (!existing.length) {
				await this.setResource(id, name, data);
				return name;
			}
			if (existing.length === 1 && (await this.getResource(id, existing[0]))?.equals(data)) return existing[0];
			conflicts.push(name);
		}
	}

	async deleteResources(id: string, names: string[]): Promise<void> {
		await Promise.all(names.map((name) => this._remove(this._resourcePath(id, name))));
	}

	async delete(id: string): Promise<void> {
		const cache = CLOUD_RESOURCES.join(new Path(this._checkedId(id)));
		if (await this._exists(cache)) await this._remove(cache);
		const metadata = FOLDER.join(new Path(`${this._checkedId(id)}.cloud.json`));
		if (await this._exists(metadata)) await this._remove(metadata);
		const markdown = this._markdownPath(id);
		const folder = this._folderPath(id);
		if (await this._exists(markdown)) await this._remove(markdown);
		if (await this._exists(folder)) await this._remove(folder);
	}

	private _markdownPath(id: string): Path {
		return FOLDER.join(new Path(`${this._checkedId(id)}${MARKDOWN}`));
	}

	private _folderPath(id: string): Path {
		return FOLDER.join(new Path(this._checkedId(id)));
	}

	private _resourcePath(id: string, name: string): Path {
		if (!isWidgetResourceName(name)) throw new Error(`Widget file name '${name}' is not valid`);
		return this._folderPath(id).join(new Path(name));
	}

	private _checkedId(id: string): string {
		if (!isWidgetId(id)) throw new Error(`Widget id '${id}' is not valid`);
		return id;
	}
}
