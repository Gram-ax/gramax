import { STORAGE_DIR_NAME } from "@app/config/const";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { RememberedFile } from "@core/Resource/findMovedFile";
import generateUniqueID from "@core/utils/generateUniqueID";
import { isVideoPath } from "@ext/markdown/elements/video/logic/videoFormats";

const HOUR = 60 * 60 * 1000;
export const TRASH_CONTENT_TTL = 24 * HOUR;
export const TRASH_RECORD_TTL = 30 * 24 * HOUR;
const CLEANUP_INTERVAL = HOUR;

const TRASH_DIR = new Path(`${STORAGE_DIR_NAME}/trash`);
const DRAFT_PREFIX = "draft-";
const CONTENT_FILE = new Path("content");
const META_FILE = new Path("meta.json");
const RECORD_NAME = /^(?:draft-)?(\d+)-[\w-]+$/;
const COPIES_DIR = TRASH_DIR.join(new Path("copies"));
const COPY_ID = /^(\d+)-[\w-]+$/;

interface CopyRecord {
	catalogName: string;
	files: RememberedFile[];
}

export interface TrashRecordMeta {
	catalogName: string;
	/** The same catalog cloned into two workspaces is two catalogs: a deletion goes back only where it was made. */
	workspace: string | null;
	path: string;
	deletedAt: number;
	/** Undo put it back at its path: what lies there is the file now, not this record. */
	returned?: boolean;
}

/** A video can take gigabytes: a copy read into memory hangs the app. It is deleted as before, past the trash. */
export const fitsAppTrash = (path: Path): boolean => !isVideoPath(path);

export default class AppTrash {
	private _cleanup: Promise<void> | null = null;
	private _cleanedAt = Number.NEGATIVE_INFINITY;

	constructor(
		private _fp: FileProvider,
		private _now: () => number = Date.now,
		private _workspace: () => string | null = () => null,
	) {}

	async put(catalogName: string, path: Path, content: Buffer): Promise<string> {
		return this.confirm(await this.keep(catalogName, path, content));
	}

	/**
	 * The bytes are safe on disk, but nothing is deleted yet: a draft no reader sees until `confirm` says the
	 * file did go, `drop` that it stayed. One never answered is cleaned up after a day.
	 */
	async keep(catalogName: string, path: Path, content: Buffer): Promise<string> {
		const draftId = `${DRAFT_PREFIX}${this._now()}-${generateUniqueID(12)}`;
		const meta: Omit<TrashRecordMeta, "deletedAt"> = {
			catalogName,
			workspace: this._workspace(),
			path: path.value,
		};
		const draft = TRASH_DIR.join(new Path(draftId));
		await this._fp.write(draft.join(CONTENT_FILE), content);
		await this._fp.write(draft.join(META_FILE), JSON.stringify(meta));
		return draftId;
	}

	async confirm(draftId: string): Promise<string> {
		const draft = TRASH_DIR.join(new Path(draftId));
		const deletedAt = this._now();
		const id = `${deletedAt}-${generateUniqueID(12)}`;
		const meta: TrashRecordMeta = { ...JSON.parse(await this._fp.read(draft.join(META_FILE))), deletedAt };

		// A record appears whole or not at all: a reader never sees content without its meta.
		await this._fp.write(draft.join(META_FILE), JSON.stringify(meta));
		await this._fp.move(draft, this._recordPath(id));

		this.cleanupInBackground();
		return id;
	}

	async draftContent(draftId: string): Promise<Buffer> {
		return this._fp.readAsBinary(TRASH_DIR.join(new Path(draftId)).join(CONTENT_FILE));
	}

	async drop(draftId: string): Promise<void> {
		if (draftId.startsWith(DRAFT_PREFIX)) await this._fp.delete(TRASH_DIR.join(new Path(draftId)));
	}

	async content(id: string): Promise<Buffer | null> {
		if (!RECORD_NAME.test(id) || id.startsWith(DRAFT_PREFIX)) return null;
		const contentPath = this._recordPath(id).join(CONTENT_FILE);
		if (!(await this._fp.exists(contentPath))) return null;
		return this._fp.readAsBinary(contentPath);
	}

	async record(id: string, catalogName: string): Promise<(TrashRecordMeta & { content: Buffer | null }) | null> {
		if (!RECORD_NAME.test(id) || id.startsWith(DRAFT_PREFIX)) return null;
		const meta = await this._meta(id);
		if (!this._isOf(meta, catalogName)) return null;
		return { ...meta, content: await this.content(id) };
	}

	async markReturned(id: string): Promise<void> {
		const meta = await this._meta(id);
		if (meta)
			await this._fp.write(this._recordPath(id).join(META_FILE), JSON.stringify({ ...meta, returned: true }));
	}

	async rememberCopy(copyId: string, catalogName: string, files: RememberedFile[]): Promise<void> {
		if (!COPY_ID.test(copyId)) return;
		const record: CopyRecord = { catalogName, files };
		await this._fp.write(this._copyPath(copyId), JSON.stringify(record));
		this.cleanupInBackground();
	}

	async rememberedFile(copyId: string, catalogName: string, path: Path): Promise<RememberedFile | null> {
		if (!COPY_ID.test(copyId) || !(await this._fp.exists(this._copyPath(copyId)))) return null;
		// Read while still being written: as good as not remembered.
		const record: CopyRecord | null = await this._fp
			.read(this._copyPath(copyId))
			.then((text) => JSON.parse(text))
			.catch((): null => null);
		if (record?.catalogName !== catalogName) return null;
		return record.files.find((file) => file.path === path.value) ?? null;
	}

	async namesIn(catalogName: string, dir: Path): Promise<string[]> {
		const names: string[] = [];
		for await (const { id, meta } of this._records(catalogName, this._now() - TRASH_CONTENT_TTL, "oldest")) {
			const path = new Path(meta.path);
			if (path.parentDirectoryPath.compare(dir) && (await this._hasContent(id)))
				names.push(path.nameWithExtension);
		}
		return names;
	}

	/** At most once an hour and never twice at a time: a deletion must not wait for a scan of the whole trash. */
	cleanupInBackground(): void {
		if (this._cleanup || this._now() - this._cleanedAt < CLEANUP_INTERVAL) return;
		this._cleanedAt = this._now();
		this._cleanup = this._sweep()
			.catch(() => undefined)
			.finally(() => {
				this._cleanup = null;
			});
	}

	/**
	 * The file as it was at `since`, if Gramax deleted it after that: the earliest such record, `content: null`
	 * once its bytes are cleaned up. `null` -- not deleted since, the file on disk is still that file.
	 */
	async deletedSince(catalogName: string, path: Path, since: number): Promise<{ content: Buffer | null } | null> {
		for await (const { id, meta } of this._records(catalogName, since, "oldest"))
			if (meta.path === path.value) return { content: await this.content(id).catch((): null => null) };
		return null;
	}

	async lastDeleted(catalogName: string, path: Path): Promise<{ id: string; content: Buffer } | null> {
		for await (const { id, meta } of this._records(catalogName, this._now() - TRASH_CONTENT_TTL, "newest")) {
			if (meta.path !== path.value) continue;
			const content = await this.content(id).catch((): null => null);
			if (content) return { id, content };
		}
		return null;
	}

	/** The records of this workspace's catalog deleted since `since`; metas are read one by one, as asked for. */
	private async *_records(catalogName: string, since: number, first: "oldest" | "newest") {
		if (!(await this._fp.exists(TRASH_DIR))) return;
		const deletedAt = (id: string) => Number(RECORD_NAME.exec(id)?.[1]);
		const ids = (await this._fp.readdir(TRASH_DIR))
			.filter((id) => !id.startsWith(DRAFT_PREFIX) && deletedAt(id) >= since)
			.sort((a, b) => (first === "oldest" ? deletedAt(a) - deletedAt(b) : deletedAt(b) - deletedAt(a)));
		for (const id of ids) {
			const meta = await this._meta(id);
			if (this._isOf(meta, catalogName) && !meta.returned) yield { id, meta };
		}
	}

	/** After the background sweep, if one runs: two sweeps at once would delete the same file twice. */
	async cleanup(): Promise<void> {
		await this._cleanup;
		await this._sweep();
	}

	private _isOf(meta: TrashRecordMeta | null, catalogName: string): boolean {
		return meta?.catalogName === catalogName && (meta.workspace ?? null) === this._workspace();
	}

	private _meta(id: string): Promise<TrashRecordMeta | null> {
		return this._fp
			.read(this._recordPath(id).join(META_FILE))
			.then((text): TrashRecordMeta => JSON.parse(text))
			.catch((): null => null);
	}

	private _hasContent(id: string): Promise<boolean> {
		return this._fp.exists(this._recordPath(id).join(CONTENT_FILE));
	}

	private async _sweep(): Promise<void> {
		if (!(await this._fp.exists(TRASH_DIR))) return;
		const now = this._now();

		for (const name of await this._fp.readdir(TRASH_DIR)) {
			const deletedAt = Number(RECORD_NAME.exec(name)?.[1]);
			if (!deletedAt) continue;

			const age = now - deletedAt;
			const recordPath = TRASH_DIR.join(new Path(name));
			const isStaleDraft = name.startsWith(DRAFT_PREFIX) && age > TRASH_CONTENT_TTL;

			if (age > TRASH_RECORD_TTL || isStaleDraft) await this._fp.delete(recordPath);
			else if (age > TRASH_CONTENT_TTL && (await this._fp.exists(recordPath.join(CONTENT_FILE))))
				await this._fp.delete(recordPath.join(CONTENT_FILE));
		}

		if (!(await this._fp.exists(COPIES_DIR))) return;
		for (const name of await this._fp.readdir(COPIES_DIR)) {
			const copiedAt = Number(COPY_ID.exec(name.replace(/\.json$/, ""))?.[1]);
			if (copiedAt && now - copiedAt > TRASH_CONTENT_TTL) await this._fp.delete(COPIES_DIR.join(new Path(name)));
		}
	}

	private _copyPath(copyId: string): Path {
		return COPIES_DIR.join(new Path(`${copyId}.json`));
	}

	private _recordPath(id: string): Path {
		return TRASH_DIR.join(new Path(id));
	}
}
