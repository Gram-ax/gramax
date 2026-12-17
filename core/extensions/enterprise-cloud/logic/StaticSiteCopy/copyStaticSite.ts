import Path from "@core/FileProvider/Path/Path";
import type FileStructure from "@core/FileStructue/FileStructure";
import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import type { StaticSiteCopyStorageData } from "@ext/enterprise-cloud/types/StaticSiteCopy";
import { siteCopyPath } from "./siteCopyLayout";
import { TarReader } from "./TarReader";

interface StaticSiteCopyOptions {
	fs: FileStructure;
	data: StaticSiteCopyStorageData;
	catalogPath: Path;
	signal: AbortSignal;
}

export const siteCopyCatalogPath = (archivePath: string): string | null => {
	const segments = archivePath.split("/").filter(Boolean);
	if (archivePath.startsWith("/") || segments.includes(".."))
		throw new Error(`Unsafe path in the archive: ${archivePath}`);
	return segments.length > 1 ? segments.slice(1).join("/") : null;
};

const readWhole = async (pieces: AsyncIterable<Uint8Array>, size: number): Promise<Buffer> => {
	const content = Buffer.alloc(size);
	let at = 0;
	for await (const piece of pieces) {
		content.set(piece, at);
		at += piece.length;
	}
	return content;
};

export const copyStaticSite = async ({ fs, data, catalogPath, signal }: StaticSiteCopyOptions): Promise<void> => {
	const { gesCloudUrl, siteId, scopePath } = data.source;
	const archive = await new GesCloudApi(gesCloudUrl).getStaticSiteCopyArchive(siteId, signal);
	const reader = new TarReader(archive);
	fs.fp.stopWatch();
	try {
		await fs.fp.mkdir(catalogPath);
		for (let entry = await reader.next(); entry; entry = await reader.next()) {
			const path = siteCopyCatalogPath(entry.path);
			const copyPath = path && siteCopyPath(scopePath, path);
			if (!copyPath) continue;

			const target = catalogPath.join(new Path(copyPath));
			if (entry.type === "directory") await fs.fp.mkdir(target);
			if (entry.type === "file") await fs.fp.write(target, await readWhole(reader.data(), entry.size));
		}
	} finally {
		await reader.close();
		fs.fp.startWatch();
	}
};
