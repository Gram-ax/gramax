import type Context from "@core/Context/Context";
import { createEventEmitter, type Event } from "@core/Event/EventEmitter";
import type CompressOptions from "@core/FileProvider/model/CompressOptions";
import type Hasher from "@core/Hash/Hasher";
import type { Hashable } from "@core/Hash/Hasher";
import assertMaxFileSize from "@core/Resource/assertMaxFileSize";
import type ResourceMovements from "@core/Resource/models/ResourceMovements";
import createNewFilePathUtils from "@core/utils/createNewFilePathUtils";
import { addEvent, Level, traced } from "@ext/loggers/opentelemetry";
import type { Buffer } from "buffer";
import type FileProvider from "../FileProvider/model/FileProvider";
import Path from "../FileProvider/Path/Path";

export type ResourceManagerEvents = Event<
	"content-read",
	{ path: Path; ctx?: Context; content: Buffer; out: { out: Buffer | true | null } }
>;

/**
 * A reference that points outside the catalog: an absolute URL (`scheme:`) or `//host/…`.
 *
 * `set` is handed raw `src`/`path` attribute values, and an external one that reaches the list stops
 * being recognisable: `getAbsolutePath` joins it onto the article path and `Path` normalises it into
 * something shaped like a catalog file, which every consumer then treats as one. The scheme part is
 * wider than `linkCreator.isExternalLink`'s `\w+:` because `vscode-file:` slipped past that check.
 */
const EXTERNAL_REFERENCE = /^(?:[\w+.-]+:|\/\/)/;

export const isExternalReference = (path: string): boolean => EXTERNAL_REFERENCE.test(path ?? "");

/**
 * A name can be stored composed (NFC) while the link is decomposed (NFD), or the other way round: git keeps whichever
 * form was staged, and Linux, NTFS and a git tree compare names byte by byte. The link's own form comes first.
 */
const unicodeForms = (path: Path): Path[] =>
	[...new Set([path.value, path.value.normalize("NFC"), path.value.normalize("NFD")])].map(
		(value) => new Path(value),
	);

// No encoder escapes a letter, a digit, `-._~`, `/` or `\`: such an escape only hides a name from the portal's checks
// on the written path (`.%67it/config`, `..%2Fother`).
const HIDING_ESCAPE = /%(?:00|2[def]|3\d|[46][1-9a-f]|[57][\da]|5[cf]|7e)/i;

const decodeResourcePath = (path: Path): Path | null => {
	if (HIDING_ESCAPE.test(path.value)) return null;
	try {
		const decoded = decodeURIComponent(path.value);
		return decoded === path.value ? null : new Path(decoded);
	} catch {
		return null;
	}
};

/** The name a link's path gives its file: URL-decoded when it holds a real escape, else as written (`100% done.xlsx`). */
export const decodeResource = (path: Path): Path => decodeResourcePath(path) ?? path;

/** One key for every spelling of the same file: URL-decoded, composed. */
export const canonicalResource = (path: Path): string => decodeResource(path).value.normalize("NFC");

/** Every name the file of a link may be stored under, the link's own first. */
export const storedForms = (path: Path): Path[] => {
	const decoded = decodeResourcePath(path);
	return (decoded ? [path, decoded] : [path]).flatMap(unicodeForms);
};

class ResourceManager implements Hashable {
	private _resources: Path[];
	private _events = createEventEmitter<ResourceManagerEvents>();

	constructor(
		private _fp: FileProvider,
		private _basePath: Path,
		private _rootPath?: Path,
		private _fallbackAbsolutePathResolver?: (path: Path) => Path,
	) {
		this._resources = [];
	}

	get basePath() {
		return this._basePath;
	}

	get rootPath() {
		return this._rootPath;
	}

	get resources() {
		return this._resources;
	}

	get events() {
		return this._events;
	}

	getAllPaths(): Path[] {
		return this._resources;
	}

	setNewBasePath(newBasePath: Path, ignoredResources?: Path[]): ResourceMovements {
		if (newBasePath.compare(this._basePath)) {
			return { oldResources: this._resources, newResources: this._resources };
		}
		const oldResources = [...this._resources];
		const absoluteNewBasePath = this._rootPath ? this._rootPath.join(newBasePath) : newBasePath;
		const newResources = this._resources.map((resource) => {
			const absoluteResource = this.getAbsolutePath(resource);
			if (ignoredResources?.some((ignoredResource) => ignoredResource.compare(absoluteResource))) return resource;

			const relativePath = absoluteNewBasePath.getRelativePath(absoluteResource);
			return relativePath;
		});
		this._basePath = newBasePath;
		this._resources = newResources;
		return { oldResources, newResources };
	}

	async move(oldPath: Path, newPath: Path): Promise<ResourceMovements> {
		if (oldPath.compare(newPath)) {
			return { oldResources: this._resources, newResources: this._resources };
		}
		const oldResources = [...this._resources];
		const newResources = [];
		for (const encodedResource of this._resources) {
			const resource = decodeResource(encodedResource);
			let newResource = new Path(`./${resource.nameWithExtension.replaceAll(oldPath.name, newPath.name)}`);
			let newAbsoluteResource = this.getAbsolutePath(newResource);
			const file = await this.resolveStored(encodedResource);
			if (!file) {
				newResources.push(newResource);
				continue;
			}

			if (await this._fp.exists(newAbsoluteResource)) {
				const basePath = newAbsoluteResource.parentDirectoryPath;
				const brothers = (await this._fp.getItems(basePath)).map((b) => b.path);
				const renamePath = createNewFilePathUtils.create(
					newAbsoluteResource,
					brothers,
					newAbsoluteResource.name,
					`.${newAbsoluteResource.extension}`,
				);
				newAbsoluteResource = renamePath;
				newResource = new Path(`./${renamePath.nameWithExtension}`);
			}

			await this._fp.move(file.absolutePath, newAbsoluteResource);
			newResources.push(newResource);
		}
		this._resources = newResources;
		return { oldResources, newResources };
	}

	async setContent(path: Path, data: string | Buffer, compress?: CompressOptions, signal?: AbortSignal) {
		this._assertMaxFileSize(data);
		const out = { data };
		return await this._fp.write(this.getAbsolutePath(path), out.data, compress, signal);
	}

	async getContent(path: Path, ctx?: Context, silent?: boolean): Promise<Buffer> {
		return traced(
			"ResourceManager.getContent",
			{ level: Level.Internal, args: [path?.value, this._basePath?.value], omitResult: true },
			async () => {
				let content = null;
				const readable = await this._resolveReadable(path);
				const absolutePath = readable.absolutePath;

				try {
					content = await this._fp.readAsBinary(absolutePath);
				} catch (e) {
					addEvent("read-failed", Level.Commands, {
						abs: absolutePath?.value,
						error: e instanceof Error ? e.message : String(e),
					});
				}

				const out = { out: null };

				if (!silent)
					await this._events.emit("content-read", {
						path: this._basePath.join(readable.path),
						ctx,
						content,
						out,
					});

				if (out.out === true) return await this.getContent(path, ctx, true);
				return out.out ?? content;
			},
		);
	}

	/**
	 * Reads through the returned manager carry `ctx`: without the request the lazy LFS loader cannot reach the
	 * storage and leaves an unfetched object's pointer in place. For code that reads on a request's behalf.
	 *
	 * The view is read-only: it shares this manager's state through the prototype, so a mutating method (`move`,
	 * `setNewBasePath`, `set`, `delete`) would write into the view and leave this one unchanged.
	 */
	withContext(ctx: Context): ResourceManager {
		const manager = Object.create(this) as ResourceManager;
		manager.getContent = (path, readCtx, silent) => this.getContent(path, readCtx ?? ctx, silent);
		return manager;
	}

	async hash(hash: Hasher) {
		await this._resources.forEachAsync(async (resource) => {
			hash.hash(await this.getContent(resource));
		});
		return hash;
	}

	async delete(path: Path) {
		const absolutePath = await this.getReadableAbsolutePath(path);
		if (!(await this._fp.exists(absolutePath))) return;
		return await this._fp.delete(absolutePath, true);
	}

	async deleteAll() {
		await Promise.all(this._resources.map(async (path) => await this.delete(path)));
	}

	set(path: Path) {
		if (EXTERNAL_REFERENCE.test(path?.value ?? "")) return;
		if (this._resources.findIndex((p) => p.compare(path)) === -1) {
			this._resources.push(path);
		}
	}

	async exists(path: Path) {
		return await this._fp.exists(await this.getReadableAbsolutePath(path));
	}

	getAbsolutePath(path: Path): Path {
		return this._rootPath
			? this._rootPath.parentDirectoryPath.join(this._getJoinRootPath().join(path))
			: this._basePath.join(path);
	}

	private _assertMaxFileSize(data: string | Buffer) {
		assertMaxFileSize(data.length ?? (data as unknown as ArrayBuffer).byteLength);
	}

	/**
	 * The file a link's `path` names, as it is stored; `null` if there is none. Anything that goes to the file system
	 * with a path taken from a link resolves it here first. Tried as written, then URL-decoded (`My%20File.xlsx` names
	 * `My File.xlsx`, a name holding `%20` literally wins), each in either Unicode form.
	 */
	async resolveStored(path: Path): Promise<{ path: Path; absolutePath: Path } | null> {
		for (const form of storedForms(path)) {
			const absolutePath = this.getAbsolutePath(form);
			if (await this._fp.exists(absolutePath)) return { path: form, absolutePath };
		}
		return null;
	}

	async getReadableAbsolutePath(path: Path): Promise<Path> {
		return (await this._resolveReadable(path)).absolutePath;
	}

	/** What a read of `path` opens: the stored file in either Unicode form, else the legacy fallback, else `path`. */
	private async _resolveReadable(path: Path): Promise<{ path: Path; absolutePath: Path }> {
		const stored = await this.resolveStored(path);
		if (stored) return stored;

		const fallbackAbsolutePath = this._fallbackAbsolutePathResolver?.(path);
		if (fallbackAbsolutePath && (await this._fp.exists(fallbackAbsolutePath))) {
			return { path, absolutePath: fallbackAbsolutePath };
		}

		return { path, absolutePath: this.getAbsolutePath(path) };
	}

	private _getJoinRootPath(basePath?: Path): Path {
		return this._rootPath
			? this._rootPath.parentDirectoryPath.subDirectory(this._rootPath).join(basePath ?? this._basePath)
			: this._basePath;
	}
}

export default ResourceManager;
