import Path from "@core/FileProvider/Path/Path";
import asyncUtils from "@core/utils/asyncUtils";
import { Asset } from "@ext/workspace/assets/Asset";
import { PluginFileParser } from "@plugins/core/PluginFileParser";
import type { PluginAssetFile, PluginConfig, PluginMetadata } from "@plugins/types";
import assert from "assert";

const PLUGINS_PATH = new Path("plugins");

export interface PluginFiles {
	path: string;
	content: string;
}

export interface PluginReadResult {
	metadata: PluginMetadata;
	script: string;
	locale?: Record<string, Record<string, string>>;
	assets?: PluginAssetFile[];
}

export interface PluginsListResult {
	plugins: PluginReadResult[];
	errors: string[];
}

export class PluginSyncError extends AggregateError {
	constructor(
		readonly pluginIds: string[],
		errors: unknown[],
	) {
		super(errors, errors.length === 1 ? String(errors[0]) : `Failed to sync ${errors.length} plugins`, {
			cause: errors[0],
		});
	}
}

export class PluginsAsset extends Asset {
	async listIds(onError?: (id: string, error: unknown) => void, excluded?: ReadonlySet<string>): Promise<string[]> {
		const names = (await this._listDir(PLUGINS_PATH)).filter((id) => !excluded?.has(id));
		const entries = await Promise.all(
			names.map(async (name) => ({
				name,
				isFolder: await this._fp.isFolder(PLUGINS_PATH.join(new Path(name))).catch((error) => {
					onError?.(name, error);
					return false;
				}),
			})),
		);
		return entries.filter((entry) => entry.isFolder).map((entry) => entry.name);
	}

	async getAll(excludedIds: readonly string[] = []): Promise<PluginsListResult> {
		const result: PluginsListResult = { plugins: [], errors: [] };
		const ids = await this.listIds((id) => result.errors.push(id), new Set(excludedIds));

		for (const id of ids) {
			try {
				const plugin = await this.get(id);
				if (plugin) result.plugins.push(plugin);
				else result.errors.push(id);
			} catch {
				result.errors.push(id);
			}
		}
		return result;
	}

	async get(pluginId: string): Promise<PluginReadResult | null> {
		const folder = PLUGINS_PATH.join(new Path(pluginId));
		if (!(await this._exists(folder))) return null;

		const files = await this._readFolder(folder);
		const paths = PluginFileParser.getPluginFilePaths(pluginId);
		const metadataFileName = PluginFileParser.getMetadataFileName(files.map((file) => file.path));

		let metadata: string | null = null;
		let script: string | null = null;
		let locale: string | null = null;

		for (const f of files) {
			if (f.path === metadataFileName) metadata = f.content;
			else if (f.path === paths.script) script = f.content;
			else if (f.path === paths.locale) locale = f.content;
		}

		if (!metadata || !script) return null;

		const parsedMetadata = PluginFileParser.parseMetadata(metadata);
		const assets = await this._readStyleAssets(folder, PluginFileParser.getStylePaths(parsedMetadata));

		return {
			metadata: parsedMetadata,
			script,
			locale: locale ? PluginFileParser.parseLocale(locale) : undefined,
			assets: assets.length ? assets : undefined,
		};
	}

	async add(pluginId: string, files: PluginFiles[]): Promise<void> {
		const folder = PLUGINS_PATH.join(new Path(pluginId));
		for (const f of files) {
			await this._write(folder.join(new Path(f.path)), f.content);
		}
	}

	async addFromConfig(plugin: PluginConfig): Promise<void> {
		const paths = PluginFileParser.getPluginFilePaths(plugin.metadata.id);
		const files: PluginFiles[] = [
			{ path: paths.metadata, content: JSON.stringify(plugin.metadata, null, 2) },
			{ path: paths.script, content: plugin.script },
		];
		if (plugin.locale) {
			files.push({ path: paths.locale, content: JSON.stringify(plugin.locale, null, 2) });
		}
		for (const asset of plugin.assets ?? []) {
			files.push({ path: PluginFileParser.getAssetStoragePath(asset), content: asset.content });
		}
		await this.add(plugin.metadata.id, files);
	}

	delete(pluginId: string): Promise<void> {
		return this._remove(PLUGINS_PATH.join(new Path(pluginId)));
	}

	async sync(plugins: PluginConfig[]): Promise<void> {
		const newIds = new Set(plugins.map((p) => p.metadata.id));
		const failures = new Map<string, unknown>();
		const existing = await this.listIds((id, error) => {
			if (!newIds.has(id)) failures.set(id, error);
		});
		const attempt = async (id: string, operation: () => Promise<void>) => {
			try {
				await operation();
			} catch (error) {
				failures.set(id, error);
			}
		};

		for (const id of existing) {
			if (!newIds.has(id)) await attempt(id, () => this.delete(id));
		}

		// Keep the worker pool running after a failed write so every plugin finishes before config-updated.
		await asyncUtils.forEachConcurrent(plugins, (plugin) =>
			attempt(plugin.metadata.id, () => this.addFromConfig(plugin)),
		);
		if (failures.size) throw new PluginSyncError([...failures.keys()], [...failures.values()]);
	}
	private async _readFolder(folder: Path): Promise<{ path: string; content: string }[]> {
		const names = await this._fp.readdir(folder);
		const results: { path: string; content: string }[] = [];
		for (const name of names) {
			try {
				const content = await this._fp.read(folder.join(new Path(name)));
				results.push({ path: name, content });
			} catch {}
		}
		return results;
	}

	private async _readStyleAssets(folder: Path, stylePaths: string[]): Promise<PluginAssetFile[]> {
		const assets: PluginAssetFile[] = [];

		for (const stylePath of stylePaths) {
			const storagePath = folder.join(new Path(PluginFileParser.getAssetStoragePath({ path: stylePath })));
			const content = await this._read(storagePath);
			assert(content != null, `Plugin style file missing: ${stylePath}`);
			assets.push({ path: stylePath, kind: "style", mimeType: "text/css", content });
		}

		return assets;
	}
}
