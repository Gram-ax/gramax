import type Path from "@core/FileProvider/Path/Path";
import { isExternalReference } from "@core/Resource/ResourceManager";
import { collectRefsFromJson } from "@ext/markdown/elements/openApi/edit/logic/getAllRefs";
import { resolveOpenApiRefPath } from "@ext/markdown/elements/openApi/OpenApiRefFiles";
import * as yaml from "js-yaml";

const refsOf = (content: Buffer): string[] => {
	try {
		return collectRefsFromJson(yaml.load(content.toString()));
	} catch {
		return [];
	}
};

type Read = (file: Path) => Promise<Buffer | null>;

/** Every local file the spec reaches by `$ref`, the spec included; remote `$ref`s stay as they are. */
const reachedFiles = async (root: Path, read: Read) => {
	const files = new Map<string, { path: Path; content: Buffer }>();
	let complete = true;
	const visit = async (file: Path) => {
		if (files.has(file.value)) return;
		const content = await read(file);
		if (!content) {
			complete = false;
			return;
		}
		files.set(file.value, { path: file, content });
		for (const ref of refsOf(content)) if (!isExternalReference(ref)) await visit(resolveOpenApiRefPath(file, ref));
	};
	await visit(root);
	return { files: [...files.values()], complete };
};

/** Keyed by the path from the spec's folder; `null` when a `$ref` leaves it or a file cannot be read. */
export const collectOpenApiBundle = async (root: Path, read: Read): Promise<Map<string, Buffer> | null> => {
	const { files, complete } = await reachedFiles(root, read);
	if (!complete) return null;
	const bundle = new Map<string, Buffer>();
	for (const { path, content } of files) {
		const inBundle = root.parentDirectoryPath.subDirectory(path);
		if (!inBundle) return null;
		bundle.set(inBundle.value, content);
	}
	return bundle;
};

export const collectOpenApiFiles = async (root: Path, read: Read): Promise<Set<string>> =>
	new Set((await reachedFiles(root, read)).files.map(({ path }) => path.value));
