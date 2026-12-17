import { isAbortError } from "@core/utils/isAbortError";
import { logError } from "@ext/loggers/opentelemetry";
import assert from "assert";
import type FileProvider from "../../FileProvider/model/FileProvider";
import type Path from "../../FileProvider/Path/Path";

export type ZipArchiveOptions = {
	signal?: AbortSignal;
	onProgress?: (percent: number) => void;
};

type ArchiveEntry = {
	isDirectory: boolean;
	path: Path;
	archivePath: string;
};

const createAbortError = () => {
	const error = new Error("Aborted");
	error.name = "AbortError";
	return error;
};

const throwIfAborted = (signal?: AbortSignal) => {
	if (signal?.aborted) throw createAbortError();
};

async function collectEntries(
	fp: FileProvider,
	currentPath: Path,
	archivePath: string,
	entries: ArchiveEntry[],
	signal?: AbortSignal,
): Promise<void> {
	throwIfAborted(signal);
	const items = await fp.getItems(currentPath);

	for (const item of items) {
		throwIfAborted(signal);
		const itemArchivePath = archivePath ? `${archivePath}/${item.name}` : item.name;

		if (item.isDirectory()) {
			entries.push({ isDirectory: true, path: item.path, archivePath: itemArchivePath });
			await collectEntries(fp, item.path, itemArchivePath, entries, signal);
		} else {
			entries.push({ isDirectory: false, path: item.path, archivePath: itemArchivePath });
		}
	}
}

export async function createZipArchive(
	fp: FileProvider,
	directoryPath: Path,
	options?: ZipArchiveOptions,
): Promise<Uint8Array> {
	const { signal, onProgress } = options ?? {};
	throwIfAborted(signal);

	const JSZip = await import("jszip");
	throwIfAborted(signal);
	const zip = new JSZip.default();

	assert(await fp.exists(directoryPath), `directory not found: ${directoryPath.value}`);
	assert(await fp.isFolder(directoryPath), `path is not a directory: ${directoryPath.value}`);

	const entries: ArchiveEntry[] = [];
	await collectEntries(fp, directoryPath, "", entries, signal);

	const totalFiles = entries.reduce((count, entry) => count + (entry.isDirectory ? 0 : 1), 0);
	let readFiles = 0;

	for (const entry of entries) {
		throwIfAborted(signal);
		if (entry.isDirectory) {
			zip.folder(entry.archivePath);
			continue;
		}
		const content = await fp.readAsBinary(entry.path);
		throwIfAborted(signal);
		zip.file(entry.archivePath, new Uint8Array(content));
		readFiles += 1;
		onProgress?.(Math.round((readFiles / totalFiles) * 50));
	}

	if (totalFiles === 0) onProgress?.(50);

	throwIfAborted(signal);
	const zipData = await zip.generateAsync(
		{
			type: "uint8array",
			compression: "DEFLATE",
			compressionOptions: {
				level: 6,
			},
		},
		(metadata) => {
			if (!signal?.aborted) onProgress?.(Math.min(100, Math.round(50 + metadata.percent * 0.5)));
		},
	);
	throwIfAborted(signal);
	return zipData;
}

export async function downloadZipArchive(
	fileProvider: FileProvider,
	directoryPath: Path,
	archiveName: string,
	options?: ZipArchiveOptions,
): Promise<boolean> {
	try {
		const zipData = await createZipArchive(fileProvider, directoryPath, options);
		const blob = new Blob([zipData], { type: "application/zip" });

		const url = URL.createObjectURL(blob);
		const link = document.createElement("a");
		link.href = url;
		link.download = `${archiveName}.zip`;

		document.body.appendChild(link);
		link.click();
		document.body.removeChild(link);

		URL.revokeObjectURL(url);
		return true;
	} catch (error) {
		if (isAbortError(error)) return false;
		logError("zip-archive-failed", error);
		throw error;
	}
}
