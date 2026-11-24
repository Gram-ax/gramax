import { isExternalReference } from "@core/Resource/ResourceManager";
import { filesOf } from "@ext/markdown/elements/onDocChange/resourceDeletions";
import OPEN_API_NAME from "@ext/markdown/elements/openApi/name";
import type { Fragment, Node } from "@tiptap/pm/model";

const isCopiable = (src: string) => !!src && !isExternalReference(src);

export const collectFiles = (content: Node | Fragment): string[] => {
	const files = new Set<string>();
	content.descendants((child) => {
		for (const file of filesOf(child)) if (isCopiable(file)) files.add(file);
	});
	return [...files];
};

export const collectOpenApiRoots = (content: Node | Fragment): string[] => {
	const roots = new Set<string>();
	content.descendants((child) => {
		if (child.type.name === OPEN_API_NAME && isCopiable(child.attrs.src)) roots.add(child.attrs.src);
	});
	return [...roots];
};
