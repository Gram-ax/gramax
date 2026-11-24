import type { Page } from "@playwright/test";

/**
 * Where the caret is: inside the article editor at all, and inside its first block — the title.
 * Read from the live selection rather than inferred from the last key pressed: a caret moved by the
 * keyboard right after Enter can land elsewhere once the title re-renders behind the rename it sent.
 */
export const caretInTitle = (page: Page) =>
	page.evaluate(() => {
		const editor = document.querySelector('[data-testid="article-editor"]');
		const first = editor?.querySelector(".ProseMirror > *");
		const anchor = window.getSelection()?.anchorNode;
		return {
			inEditor: !!editor && editor.contains(document.activeElement),
			inTitle: !!first && !!anchor && first.contains(anchor),
		};
	});
