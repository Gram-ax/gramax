import { createReadStream } from "node:fs";
import { rm } from "node:fs/promises";
import { Readable } from "node:stream";
import type { LfsObjectFile } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import type { Detached, MediaLog, MediaObjectFile } from "@ext/media/stream";
import {
	type MediaObjectCache,
	ObjectPreparations,
	type Preparation,
	type PreparationError,
} from "@ext/media/stream/objects";
import { remember } from "@ext/media/stream/remember";

const IDLE_TIMEOUT_MS = 60_000;
const ERROR_TTL_MS = 30_000;
const PULLABLE_TTL_MS = 30 * 60 * 1000;

const MAX_PULLABLE = 1000;

export interface PortalVideoPull {
	oid: string;
	size: number;
	pull: () => Promise<LfsObjectFile | null>;
	/** git keeps its copy: an object the eager pull fetches anyway is not taken off its disk. */
	keepsGitCopy: boolean;
}

export type PulledObject = { file: MediaObjectFile } | { refused: PreparationError | "aborted" };

const abortion = (signal: AbortSignal) =>
	new Promise<void>((resolve) => {
		if (signal.aborted) resolve();
		else signal.addEventListener("abort", () => resolve(), { once: true });
	});

export interface PortalVideoFilesOptions {
	maxBytes: number;
	maxDownloads: number;
	log: MediaLog;
	detached: Detached;
	now?: () => number;
}

const fileStream = (path: string) => Readable.toWeb(createReadStream(path)) as unknown as ReadableStream<Uint8Array>;

// The LFS objects of the videos a portal cannot stream, pulled by its git and moved into a store with a size limit.
export class PortalVideoFiles {
	private readonly _preparations: ObjectPreparations;
	private readonly _now: () => number;
	private readonly _pullable = new Map<string, number>();
	private readonly _gitCopies = new Map<string, string>();

	constructor(
		private readonly _store: MediaObjectCache,
		private readonly _options: PortalVideoFilesOptions,
	) {
		this._now = _options.now ?? Date.now;
		this._preparations = new ObjectPreparations(_store, {
			maxDownloads: _options.maxDownloads,
			idleTimeoutMs: IDLE_TIMEOUT_MS,
			errorTtlMs: ERROR_TTL_MS,
			now: this._now,
			onError: (oid, code, error) => _options.log("cache-failed", { oid, code, error: String(error ?? "") }),
			detached: _options.detached,
		});
	}

	fits(size: number): boolean {
		return size <= this._options.maxBytes;
	}

	// Decided where the video's source is: the status polls of its pull do not ask the git host each time.
	allowPull(oid: string) {
		remember(this._pullable, oid, this._now() + PULLABLE_TTL_MS, MAX_PULLABLE);
	}

	isPullAllowed(oid: string): boolean {
		return (this._pullable.get(oid) ?? 0) > this._now();
	}

	async file(oid: string): Promise<MediaObjectFile | null> {
		const file = await this._store.get(oid);
		if (file) await this._dropGitCopy(oid);
		return file;
	}

	async prepare({ oid, size, pull, keepsGitCopy }: PortalVideoPull): Promise<Preparation> {
		const preparation = await this._preparations.prepare(oid, size, async () => {
			const pulled = await pull();
			if (!pulled) return { failed: "upstream" };
			if (pulled.oid !== oid || pulled.size !== size) return { failed: "corrupt" };
			if (!keepsGitCopy) this._gitCopies.set(oid, pulled.path);
			return { body: fileStream(pulled.path), length: pulled.size };
		});
		if (preparation.state === "ready") await this._dropGitCopy(oid);
		return preparation;
	}

	/** The object once it is in the store, pulled first if it is not, unless the one waiting goes away. */
	async whenPulled(pull: PortalVideoPull, signal: AbortSignal): Promise<PulledObject> {
		const gone = abortion(signal);
		for (;;) {
			const preparation = await this.prepare(pull);
			if (preparation.state === "error") return { refused: preparation.code };
			if (preparation.state === "ready") {
				const file = await this.file(pull.oid);
				return file ? { file } : { refused: "upstream" };
			}
			await Promise.race([this._preparations.settled(pull.oid), gone]);
			if (signal.aborted) return { refused: "aborted" };
		}
	}

	// Only once the store holds the object: after a failed write, git's copy is what the next attempt starts from.
	private async _dropGitCopy(oid: string) {
		const path = this._gitCopies.get(oid);
		if (!path) return;
		this._gitCopies.delete(oid);
		await rm(path, { force: true });
	}
}
