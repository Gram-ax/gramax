import type { PreTransformerFunc } from "@ext/markdown/core/Parser/Transformer/preTransformTokens";
import type { Token } from "@ext/markdown/core/render/logic/Markdoc";
import { isSaltBlock } from "@ext/markdown/elements/diagrams/diagrams/salt/isSaltSource";
import { isGalleryToken } from "@ext/markdown/elements/gallery/edit/logic/galleryFenceTokenTransformer";

/**
 * A UI mockup is never a gallery tile (see `isGalleryItem`). One written inside a gallery is read right after it, so
 * the editor, the portal and the print agree on where it is; a gallery left with nothing in it is dropped.
 */
const saltOutOfGalleries: PreTransformerFunc = ({ tokens }) => {
	const result: Token[] = [];
	let open = -1;
	let mockups: Token[] = [];

	for (const token of tokens) {
		if (isGalleryToken(token, "open")) open = result.length;
		else if (open !== -1 && token.type === "fence" && isSaltBlock(token.info, token.content)) {
			mockups.push(token);
			continue;
		} else if (open !== -1 && isGalleryToken(token, "close")) {
			if (result.length === open + 1) result.pop();
			else result.push(token);
			result.push(...mockups);
			mockups = [];
			open = -1;
			continue;
		}
		result.push(token);
	}

	return [...result, ...mockups];
};

export default saltOutOfGalleries;
