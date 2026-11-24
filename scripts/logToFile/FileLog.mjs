/* global process, Buffer */
import fs from "fs";
import path from "path";
import { pipeline } from "stream/promises";
import { format } from "util";
import { createGzip } from "zlib";

const ROTATING_SUFFIX = ".rotating";
const DEFAULT_MAX_SIZE_MB = 50;
const DEFAULT_MAX_FILES = 100;

/**
 * @typedef {object} FileLogOptions
 * @property {string} filePath
 * @property {number} maxSizeBytes
 * @property {number} maxFiles - live file included: `maxFiles - 1` gzip archives are kept
 */

/**
 * Size-rotated log file: the live log is always
 * `filePath`, archives are `<name>1<ext>.gz` (newest) ... `<name>{maxFiles-1}<ext>.gz` (oldest).
 * A restart appends to the live file. Writes are synchronous so nothing is lost on crash; compression runs
 * off the write path.
 */
export default class FileLog {
	/** @param {FileLogOptions} options */
	constructor(options) {
		this._options = options;
		this._archiving = Promise.resolve();
		this._rotations = 0;
		this._dir = path.dirname(options.filePath);
		this._ext = path.extname(options.filePath);
		this._name = path.basename(options.filePath, this._ext);

		fs.mkdirSync(this._dir, { recursive: true });
		const stale = fs
			.readdirSync(this._dir)
			.filter((file) => file.startsWith(`${this._name}${this._ext}${ROTATING_SUFFIX}`))
			.sort();
		for (const file of stale) this._archive(path.join(this._dir, file));

		this._open();
		if (this._size >= this._options.maxSizeBytes) this._rotate();
	}

	/** @param {string | Buffer} data */
	write(data) {
		const buffer = typeof data === "string" ? Buffer.from(data) : data;
		fs.writeSync(this._fd, buffer);
		this._size += buffer.byteLength;
		if (this._size >= this._options.maxSizeBytes) this._rotate();
	}

	/** Resolves when every pending archive is compressed */
	flush() {
		return this._archiving;
	}

	close() {
		fs.closeSync(this._fd);
	}

	_open() {
		this._fd = fs.openSync(this._options.filePath, "a");
		this._size = fs.fstatSync(this._fd).size;
	}

	_rotate() {
		fs.closeSync(this._fd);
		// unique and sortable: several rotations may happen within one millisecond
		const id = `${Date.now()}-${String(++this._rotations).padStart(6, "0")}`;
		const rotating = `${this._options.filePath}${ROTATING_SUFFIX}-${id}`;
		fs.renameSync(this._options.filePath, rotating);
		this._open();
		this._archive(rotating);
	}

	/** @param {string} source */
	_archive(source) {
		const archive = (index) => path.join(this._dir, `${this._name}${index}${this._ext}.gz`);

		this._archiving = this._archiving
			.then(async () => {
				await fs.promises.rm(archive(this._options.maxFiles - 1), { force: true });
				for (let i = this._options.maxFiles - 2; i >= 1; i--) {
					await fs.promises.rename(archive(i), archive(i + 1)).catch(() => {});
				}
				await pipeline(fs.createReadStream(source), createGzip(), fs.createWriteStream(archive(1)));
				await fs.promises.rm(source);
			})
			.catch((e) => process.stderr.write(`Log file rotation failed: ${format(e)}\n`));
	}
}

/**
 * `LOG_FILE_PATH` (required), `LOG_FILE_MAX_SIZE_MB` (default 50), `LOG_FILE_MAX_FILES` (default 100, live file included)
 * @param {Record<string, string | undefined>} env
 * @returns {FileLogOptions}
 */
export const readFileLogOptions = (env) => {
	const maxSizeMb = Number(env.LOG_FILE_MAX_SIZE_MB || DEFAULT_MAX_SIZE_MB);
	const maxFiles = Number(env.LOG_FILE_MAX_FILES || DEFAULT_MAX_FILES);

	if (!env.LOG_FILE_PATH) throw new Error("LOG_FILE_PATH is required");
	if (!(maxSizeMb > 0)) throw new Error("LOG_FILE_MAX_SIZE_MB must be positive");
	if (!(maxFiles > 1)) throw new Error("LOG_FILE_MAX_FILES must be at least 2");

	return { filePath: env.LOG_FILE_PATH, maxSizeBytes: maxSizeMb * 1024 * 1024, maxFiles };
};
